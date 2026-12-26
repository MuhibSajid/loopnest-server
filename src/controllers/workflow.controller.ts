import type { Request, Response } from "express";
import mongoose, { isValidObjectId, Types } from "mongoose";
import { z } from "zod";
import { asyncHandler } from "../utils/asyncHandler.js";
import { notifyStatus } from "../utils/notify.js";
import { ApiError } from "../utils/ApiError.js";
import { Request as Pickup, RecyclingCenter } from "../models/index.js";
import { REQUEST_STATUSES, PAYMENT_STATUSES, type RequestStatus } from "../utils/status.js";

const id = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");
const round2 = (n: number) => Math.round(n * 100) / 100;

const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  status: z.enum(REQUEST_STATUSES).optional(),
  paymentStatus: z.enum(PAYMENT_STATUSES).optional(),
  areaId: id.optional(),
  operatorId: id.optional(),
  search: z.string().trim().max(50).optional(),
  sort: z.enum(["newest", "oldest", "pickup"]).default("newest"),
});

const SORTS = {
  newest: { createdAt: -1 },
  oldest: { createdAt: 1 },
  pickup: { preferredDate: 1, createdAt: 1 },
} as const;


// Operator শুধু নিজের রিকোয়েস্ট পায়, Admin সব পায়
function scope(req: Request): Record<string, unknown> {
  return req.user!.role === "operator" ? { operatorId: req.user!.id } : {};
}

function own(req: Request) {
  const rid = String(req.params.id);
  if (!isValidObjectId(rid)) throw new ApiError(400, "Invalid request id");
  return { _id: rid, ...scope(req) };
}

// অনুমোদিত স্ট্যাটাসে থাকলে তবেই আপডেট হয়
async function move(req: Request, res: Response, from: RequestStatus[], set: Record<string, unknown>) {
  const filter = own(req);
  const data = await Pickup.findOneAndUpdate(
    { ...filter, status: { $in: from } },
    { $set: set },
    { returnDocument: "after", runValidators: true }
  ).lean();
  if (!data) {
    const current = await Pickup.findOne(filter).lean();
    if (!current) throw new ApiError(404, "Request not found");
    throw new ApiError(409, `Not allowed while status is ${current.status}`);
  }
  await notifyStatus(data);
  res.json({ success: true, data });
}

export const list = asyncHandler(async (req, res) => {
  const q = listQuery.parse(req.query);
  const filter: Record<string, unknown> = scope(req);
  if (q.status) filter.status = q.status;
  if (q.paymentStatus) filter.paymentStatus = q.paymentStatus;
  if (q.operatorId && req.user!.role === "admin") filter.operatorId = q.operatorId;
  if (q.areaId) filter.areaId = q.areaId;
  if (q.search) {
    const rx = new RegExp(q.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.$or = [{ requestNo: rx }, { customerName: rx }, { customerEmail: rx }];
  }
  const [data, total] = await Promise.all([
        Pickup.find(filter).sort(SORTS[q.sort]).skip((q.page - 1) * q.limit).limit(q.limit).lean(),
    Pickup.countDocuments(filter),
  ]);
  res.json({ success: true, data, meta: { page: q.page, limit: q.limit, total, totalPages: Math.ceil(total / q.limit) } });
});

export const details = asyncHandler(async (req, res) => {
  const data = await Pickup.findOne(own(req)).lean();
  if (!data) throw new ApiError(404, "Request not found");
  res.json({ success: true, data });
});

/* ---------- Admin ---------- */
// সংগ্রহ শুরুর আগে Admin বাতিল করতে পারে
export const cancel = asyncHandler((req, res) =>
  move(req, res, ["REQUESTED", "APPROVED", "SCHEDULED"], { status: "CANCELLED" })
);

export const reject = asyncHandler(async (req, res) => {
  const { reason } = z.object({ reason: z.string().trim().min(3).max(300) }).parse(req.body);
  await move(req, res, ["REQUESTED", "APPROVED", "SCHEDULED"], { status: "REJECTED", rejectionReason: reason });
});

// নিয়োগ বা পুনঃনিয়োগ: সংগ্রহ শুরুর আগে
export const assign = asyncHandler(async (req, res) => {
  const { operatorId } = z.object({ operatorId: id }).parse(req.body);
  const op = await mongoose.connection
    .collection("user")
    .findOne({ _id: new Types.ObjectId(operatorId), role: "operator", isActive: { $ne: false } });
  if (!op) throw new ApiError(400, "Operator is not available");
  const set = { operatorId, operatorName: String(op.name) };

  // নতুন রিকোয়েস্টে operator বাছলেই approve হয়
  if (await Pickup.exists({ ...own(req), status: "REQUESTED" }))
    return move(req, res, ["REQUESTED"], { ...set, status: "APPROVED" });

  await move(req, res, ["APPROVED", "SCHEDULED"], set);
});

/* ---------- Operator ---------- */
export const schedule = asyncHandler(async (req, res) => {
  const body = z
    .object({ scheduledDate: z.iso.date(), scheduledTimeSlot: z.string().trim().min(3).max(40) })
    .parse(req.body);
  const today = new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10);
  if (body.scheduledDate < today) throw new ApiError(400, "Date cannot be in the past");
  await move(req, res, ["APPROVED", "SCHEDULED"], { ...body, status: "SCHEDULED" });
});

export const collect = asyncHandler(async (req, res) => {
  const body = z
    .object({
      items: z.array(z.object({ itemId: id, actualWeight: z.number().min(0).max(1000) })).min(1),
      notes: z.string().trim().max(500).default(""),
      proofImages: z.array(z.url()).max(5).default([]),
    })
    .parse(req.body);

  const doc = await Pickup.findOne(own(req));
  if (!doc) throw new ApiError(404, "Request not found");
  if (doc.status !== "SCHEDULED") throw new ApiError(409, `Not allowed while status is ${doc.status}`);

  const weights = new Map(body.items.map((i) => [i.itemId.toLowerCase(), i.actualWeight]));
  let fee = 0;
  for (const item of doc.items) {
    const weight = weights.get(String(item._id));
    if (weight === undefined) throw new ApiError(400, `Actual weight missing for ${item.categoryName}`);
    item.actualWeight = weight;
    fee += weight * item.pricePerKg;
  }
  if (fee <= 0) throw new ApiError(400, "Total weight must be greater than zero");

  doc.finalFee = round2(fee);
  doc.status = "COLLECTED";
  doc.collectedAt = new Date();
  doc.collectionNotes = body.notes;
  doc.collectionProofImages = body.proofImages;
  await doc.save();
  await notifyStatus(doc);
  res.json({ success: true, data: doc });
});

// সংগ্রহের পর পেমেন্টের জন্য পাঠানো
export const requestPayment = asyncHandler((req, res) =>
  move(req, res, ["COLLECTED"], { status: "AWAITING_PAYMENT" })
);

// পেমেন্টের পর রিসাইক্লিং; সব আইটেম হয়ে গেলে COMPLETED
export const recycle = asyncHandler(async (req, res) => {
  const body = z
    .object({
      items: z
        .array(
          z.object({
            itemId: id,
            recyclableWeight: z.number().min(0),
            nonRecyclableWeight: z.number().min(0),
            recyclingCenterId: id.optional(),
            processingNotes: z.string().trim().max(300).default(""),
          })
        )
        .min(1),
    })
    .parse(req.body);

  const doc = await Pickup.findOne(own(req));
  if (!doc) throw new ApiError(404, "Request not found");
  if (doc.status !== "PAID") throw new ApiError(409, `Not allowed while status is ${doc.status}`);

  for (const input of body.items) {
    const item = doc.items.id(input.itemId);
    if (!item) throw new ApiError(400, "Item not found in this request");
    if (Math.abs(input.recyclableWeight + input.nonRecyclableWeight - (item.actualWeight ?? 0)) > 0.001)
      throw new ApiError(400, `Processed weight must equal actual weight for ${item.categoryName}`);
    if (input.recyclingCenterId && !(await RecyclingCenter.exists({ _id: input.recyclingCenterId, isActive: true })))
      throw new ApiError(400, "Recycling center is not available");
    const { itemId, ...values } = input;
    item.set({ ...values, processingStatus: "PROCESSED" });
  }

  if (doc.items.every((i) => i.processingStatus === "PROCESSED")) {
    doc.status = "COMPLETED";
    doc.completedAt = new Date();
  }
  await doc.save();
  if (doc.status === "COMPLETED") await notifyStatus(doc);
  res.json({ success: true, data: doc });
});