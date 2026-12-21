import type { Request, Response } from "express";
import mongoose, { Types, isValidObjectId } from "mongoose";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";
import { Request as RequestModel } from "../models/index.js";
import { updateOperatorSchema, listOperatorQuerySchema } from "../validators/operator.validator.js";

// Better Auth owns the "user" collection; Express reads and edits only operator accounts here.
const users = () => mongoose.connection.collection("user");

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function getObjectId(req: Request): Types.ObjectId {
  const id = String(req.params.id);
  if (!isValidObjectId(id)) throw new ApiError(400, "Invalid operator id");
  return new Types.ObjectId(id);
}

const publicFields = { name: 1, email: 1, phone: 1, image: 1, isActive: 1, createdAt: 1 };

async function findOperator(oid: Types.ObjectId) {
  const op = await users().findOne({ _id: oid, role: "operator" }, { projection: publicFields });
  if (!op) throw new ApiError(404, "Operator not found");
  return op;
}

export const listOperators = asyncHandler(async (req: Request, res: Response) => {
  const q = listOperatorQuerySchema.parse(req.query);

  const filter: Record<string, unknown> = { role: "operator" };
  if (q.status === "active") filter.isActive = { $ne: false };
  if (q.status === "inactive") filter.isActive = false;
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), "i");
    filter.$or = [{ name: rx }, { email: rx }, { phone: rx }];
  }

  const sortMap = {
    newest: { createdAt: -1 },
    oldest: { createdAt: 1 },
    name: { name: 1 },
  } as const;

  const [data, total] = await Promise.all([
    users()
      .find(filter, { projection: publicFields })
      .sort(sortMap[q.sort])
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .toArray(),
    users().countDocuments(filter),
  ]);

  // How many requests each operator in this page has been assigned
  const ids = data.map((o) => String(o._id));
  const counts = await RequestModel.aggregate<{ _id: string; count: number }>([
    { $match: { operatorId: { $in: ids } } },
    { $group: { _id: "$operatorId", count: { $sum: 1 } } },
  ]);
  const countMap = new Map(counts.map((c) => [c._id, c.count]));

  res.json({
    success: true,
    data: data.map((o) => ({
      ...o,
      isActive: o.isActive !== false,
      assignedRequests: countMap.get(String(o._id)) ?? 0,
    })),
    meta: { page: q.page, limit: q.limit, total, totalPages: Math.ceil(total / q.limit) },
  });
});

export const getOperator = asyncHandler(async (req: Request, res: Response) => {
  const oid = getObjectId(req);
  const op = await findOperator(oid);

  const byStatus = await RequestModel.aggregate<{ _id: string; count: number }>([
    { $match: { operatorId: String(oid) } },
    { $group: { _id: "$status", count: { $sum: 1 } } },
  ]);
  const stats = Object.fromEntries(byStatus.map((s) => [s._id, s.count]));
  const assignedRequests = byStatus.reduce((sum, s) => sum + s.count, 0);

  res.json({
    success: true,
    data: { ...op, isActive: op.isActive !== false, assignedRequests, stats },
  });
});

export const updateOperator = asyncHandler(async (req: Request, res: Response) => {
  const oid = getObjectId(req);
  const body = updateOperatorSchema.parse(req.body);
  await findOperator(oid);

  await users().updateOne({ _id: oid, role: "operator" }, { $set: { ...body, updatedAt: new Date() } });
  const data = await findOperator(oid);
  res.json({
    success: true,
    message: "Operator updated",
    data: { ...data, isActive: data.isActive !== false },
  });
});

// No request history -> account removed. Has request history -> deactivated instead.
export const deleteOperator = asyncHandler(async (req: Request, res: Response) => {
  const oid = getObjectId(req);
  await findOperator(oid);

  const hasHistory = await RequestModel.exists({ operatorId: String(oid) });
  if (hasHistory) {
    await users().updateOne({ _id: oid }, { $set: { isActive: false, updatedAt: new Date() } });
    return res.json({
      success: true,
      deactivated: true,
      message: "Operator has collection records, so the account was deactivated instead of deleted",
    });
  }

  // userId can be stored as ObjectId or string depending on the adapter, so match both
  const ids = [oid, String(oid)];
  await mongoose.connection.collection("session").deleteMany({ userId: { $in: ids } } as never);
  await mongoose.connection.collection("account").deleteMany({ userId: { $in: ids } } as never);
  await users().deleteOne({ _id: oid, role: "operator" });
  res.json({ success: true, deleted: true, message: "Operator deleted" });
});