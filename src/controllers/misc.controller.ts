import mongoose, { isValidObjectId, Types } from "mongoose";
import type { Request } from "express";
import { z } from "zod";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";
import { Notification, Payment, RecyclingCenter, Request as Pickup } from "../models/index.js";

function getId(req: Request) {
  const id = String(req.params.id);
  if (!isValidObjectId(id)) throw new ApiError(400, "Invalid id");
  return id;
}

/* ---------- Notifications ---------- */
export const notifications = asyncHandler(async (req, res) => {
  const userId = req.user!.id;
  const [data, unread] = await Promise.all([
    Notification.find({ userId }).sort({ createdAt: -1 }).limit(30).lean(),
    Notification.countDocuments({ userId, isRead: false }),
  ]);
  res.json({ success: true, data, unread });
});

export const readOne = asyncHandler(async (req, res) => {
  const r = await Notification.updateOne({ _id: getId(req), userId: req.user!.id }, { isRead: true });
  if (!r.matchedCount) throw new ApiError(404, "Notification not found");
  res.json({ success: true });
});

export const readAll = asyncHandler(async (req, res) => {
  await Notification.updateMany({ userId: req.user!.id, isRead: false }, { isRead: true });
  res.json({ success: true });
});

/* ---------- Profile ---------- */
const users = () => mongoose.connection.collection("user");
const me = (req: Request) => ({ _id: new Types.ObjectId(req.user!.id) });
const fields = { projection: { name: 1, email: 1, role: 1, phone: 1, address: 1, image: 1 } };

export const getProfile = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await users().findOne(me(req), fields) });
});

export const updateProfile = asyncHandler(async (req, res) => {
  // role, email, isActive এখান থেকে বদলানো যায় না
  const body = z
    .object({
      name: z.string().trim().min(2).max(60),
      phone: z.string().trim().min(6).max(20),
      address: z.string().trim().max(250),
      image: z.url(),
    })
    .partial()
    .parse(req.body);
  if (!Object.keys(body).length) throw new ApiError(400, "Nothing to update");
  await users().updateOne(me(req), { $set: { ...body, updatedAt: new Date() } });
  res.json({ success: true, data: await users().findOne(me(req), fields) });
});

/* ---------- Recycling centers ---------- */
const centerBody = z.object({
  name: z.string().trim().min(2).max(100),
  location: z.string().trim().min(2).max(200),
  isActive: z.boolean().optional(),
});

export const listCenters = asyncHandler(async (req, res) => {
  const filter = req.user!.role === "admin" ? {} : { isActive: true };
  res.json({ success: true, data: await RecyclingCenter.find(filter).sort({ name: 1 }).lean() });
});

export const createCenter = asyncHandler(async (req, res) => {
  res.status(201).json({ success: true, data: await RecyclingCenter.create(centerBody.parse(req.body)) });
});

export const updateCenter = asyncHandler(async (req, res) => {
  const data = await RecyclingCenter.findByIdAndUpdate(getId(req), centerBody.partial().parse(req.body), {
    returnDocument: "after",
    runValidators: true,
  });
  if (!data) throw new ApiError(404, "Recycling center not found");
  res.json({ success: true, data });
});

// ব্যবহৃত হলে মোছা হয় না, নিষ্ক্রিয় হয়
export const deleteCenter = asyncHandler(async (req, res) => {
  const id = getId(req);
  const used = await Pickup.exists({ "items.recyclingCenterId": id });
  const data = used
    ? await RecyclingCenter.findByIdAndUpdate(id, { isActive: false })
    : await RecyclingCenter.findByIdAndDelete(id);
  if (!data) throw new ApiError(404, "Recycling center not found");
  res.json({ success: true, message: used ? "Center deactivated" : "Center deleted" });
});

/* ---------- Dashboard ---------- */
export const stats = asyncHandler(async (req, res) => {
  const { id, role } = req.user!;
  const match = role === "admin" ? {} : role === "operator" ? { operatorId: id } : { customerId: id };
  const paid = role === "admin" ? { status: "PAID" } : { status: "PAID", customerId: id };

  const [byStatus, byCategory, byArea, weights, monthly] = await Promise.all([
    Pickup.aggregate([{ $match: match }, { $group: { _id: "$status", count: { $sum: 1 } } }]),
    Pickup.aggregate([
      { $match: match },
      { $unwind: "$items" },
      { $group: { _id: "$items.categoryName", weight: { $sum: { $ifNull: ["$items.actualWeight", 0] } }, items: { $sum: 1 } } },
    ]),
    Pickup.aggregate([{ $match: match }, { $group: { _id: "$areaName", count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
    Pickup.aggregate([
      { $match: match },
      { $unwind: "$items" },
      {
        $group: {
          _id: null,
          collected: { $sum: { $ifNull: ["$items.actualWeight", 0] } },
          recyclable: { $sum: { $ifNull: ["$items.recyclableWeight", 0] } },
          nonRecyclable: { $sum: { $ifNull: ["$items.nonRecyclableWeight", 0] } },
        },
      },
    ]),
    role === "operator"
      ? Promise.resolve([])
      : Payment.aggregate([
          { $match: paid },
          { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$paidAt", timezone: "Asia/Dhaka" } }, amount: { $sum: "$amount" } } },
          { $sort: { _id: 1 } },
        ]),
  ]);

  // এগুলো শুধু Admin ড্যাশবোর্ডের জন্য
  let adminStats = {};
  if (role === "admin") {
    const [totalCustomers, totalOperators, monthlyRequests, byCenter] = await Promise.all([
      // role ফাঁকা থাকলে customer ধরা হয় (verifyToken-এর মতো)
      users().countDocuments({ role: { $in: ["customer", null] } }),
      users().countDocuments({ role: "operator" }),
      Pickup.aggregate([
        { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$createdAt", timezone: "Asia/Dhaka" } }, count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
      Pickup.aggregate([
        { $unwind: "$items" },
        { $match: { "items.recyclingCenterId": { $ne: null } } },
        { $group: { _id: "$items.recyclingCenterId", weight: { $sum: "$items.recyclableWeight" } } },
        { $lookup: { from: RecyclingCenter.collection.name, localField: "_id", foreignField: "_id", as: "center" } },
        { $project: { _id: { $ifNull: [{ $first: "$center.name" }, "Deleted center"] }, weight: 1 } },
      ]),
    ]);
    adminStats = { totalCustomers, totalOperators, monthlyRequests, byCenter };
  }

  res.json({
    success: true,
    data: {
      ...adminStats,
      total: byStatus.reduce((n, s) => n + s.count, 0),
      byStatus, byCategory, byArea, monthly,
      weights: weights[0] ?? { collected: 0, recyclable: 0, nonRecyclable: 0 },
    },
  });
});