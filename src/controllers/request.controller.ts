import { randomBytes } from "node:crypto";
import { isValidObjectId } from "mongoose";
import type { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";
import { Area, Category, Request as RequestModel } from "../models/index.js";
import { createRequestSchema, listMyRequestsQuerySchema } from "../validators/request.validator.js";
import { notifyAdmins } from "../utils/notify.js";
import type { RequestStatus } from "../utils/status.js";


const round2 = (n: number) => Math.round(n * 100) / 100;

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const CANCELLABLE: RequestStatus[] = ["REQUESTED", "APPROVED", "SCHEDULED"];

function getId(req: Request): string {
  const id = String(req.params.id);
  if (!isValidObjectId(id)) throw new ApiError(400, "Invalid request id");
  return id;
}

function makeRequestNo() {
  const day = new Date().toISOString().slice(0, 10).replaceAll("-", "");
  return `LN-${day}-${randomBytes(3).toString("hex").toUpperCase()}`;
}

/* ---------- Customer ---------- */

export const createRequest = asyncHandler(async (req: Request, res: Response) => {
  const body = createRequestSchema.parse(req.body);
  const user = req.user!;

  const area = await Area.findOne({ _id: body.areaId, isActive: true }).lean();
  if (!area) throw new ApiError(400, "Selected area is not available");

  const ids = [...new Set(body.items.map((i) => i.categoryId))];
  const categories = await Category.find({ _id: { $in: ids }, isActive: true }).lean();
  const byId = new Map(categories.map((c) => [String(c._id), c]));

  // নাম ও দাম ডেটাবেস থেকে কপি হয়, client-এর পাঠানো দাম নেওয়া হয় না
  const items = body.items.map((item) => {
    const category = byId.get(item.categoryId.toLowerCase());
    if (!category) throw new ApiError(400, "One of the selected categories is not available");
    return { ...item, categoryName: category.name, pricePerKg: category.pricePerKg };
  });

  const estimatedFee = round2(items.reduce((sum, i) => sum + i.pricePerKg * i.estimatedWeight, 0));

  const data = await RequestModel.create({
    requestNo: makeRequestNo(),
    customerId: user.id,
    customerName: user.name,
    customerEmail: user.email,
    customerPhone: body.customerPhone,
    items,
    pickupAddress: body.pickupAddress,
    areaId: area._id,
    areaName: area.name,
    preferredDate: new Date(body.preferredDate),
    preferredTimeSlot: body.preferredTimeSlot,
    instructions: body.instructions,
    estimatedFee,
  });

  await notifyAdmins(data);
  res.status(201).json({ success: true, message: "Pickup request created", data });
});

export const listMyRequests = asyncHandler(async (req: Request, res: Response) => {
  const q = listMyRequestsQuerySchema.parse(req.query);

  const filter: Record<string, unknown> = { customerId: req.user!.id };
  if (q.status) filter.status = q.status;
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), "i");
    filter.$or = [{ requestNo: rx }, { "items.categoryName": rx }, { areaName: rx }];
  }

  const [data, total] = await Promise.all([
    RequestModel.find(filter)
      .sort({ createdAt: q.sort === "newest" ? -1 : 1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .lean(),
    RequestModel.countDocuments(filter),
  ]);

  res.json({
    success: true,
    data,
    meta: { page: q.page, limit: q.limit, total, totalPages: Math.ceil(total / q.limit) },
  });
});

export const getMyRequest = asyncHandler(async (req: Request, res: Response) => {
  // customerId ফিল্টারে থাকায় অন্যের রিকোয়েস্ট 404 দেখায়
  const data = await RequestModel.findOne({ _id: getId(req), customerId: req.user!.id }).lean();
  if (!data) throw new ApiError(404, "Request not found");
  res.json({ success: true, data });
});

export const cancelMyRequest = asyncHandler(async (req: Request, res: Response) => {
  const own = { _id: getId(req), customerId: req.user!.id };

  // একটি অপারেশনেই যাচাই ও আপডেট, যাতে মাঝখানে স্ট্যাটাস বদলে গেলে বাতিল না হয়
  const data = await RequestModel.findOneAndUpdate(
    { ...own, status: { $in: CANCELLABLE } },
    { $set: { status: "CANCELLED" } },
    { returnDocument: "after" }
  ).lean();

  if (!data) {
    const current = await RequestModel.findOne(own).lean();
    if (!current) throw new ApiError(404, "Request not found");
    throw new ApiError(409, `A request with status ${current.status} cannot be cancelled`);
  }

  res.json({ success: true, message: "Request cancelled", data });
});