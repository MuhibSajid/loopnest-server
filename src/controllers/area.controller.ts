import type { Request, Response } from "express";
import { isValidObjectId } from "mongoose";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";
import { Area, Request as RequestModel } from "../models/index.js";
import {
  createAreaSchema,
  updateAreaSchema,
  listAreaQuerySchema,
  publicAreaQuerySchema,
} from "../validators/area.validator.js";

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const exactCI = (s: string) => new RegExp(`^${escapeRegex(s)}$`, "i");

function getId(req: Request): string {
  const id = String(req.params.id);
  if (!isValidObjectId(id)) throw new ApiError(400, "Invalid area id");
  return id;
}

async function assertAreaFree(name: string, city: string, exceptId?: string) {
  const found = await Area.findOne({
    name: exactCI(name),
    city: exactCI(city),
    ...(exceptId ? { _id: { $ne: exceptId } } : {}),
  }).lean();
  if (found) throw new ApiError(409, "This area already exists in that city");
}

/* ---------- Public (used by the pickup form) ---------- */

export const listActiveAreas = asyncHandler(async (req: Request, res: Response) => {
  const q = publicAreaQuerySchema.parse(req.query);
  const filter: Record<string, unknown> = { isActive: true };
  if (q.city) filter.city = exactCI(q.city);

  const data = await Area.find(filter).sort({ city: 1, name: 1 }).lean();
  res.json({ success: true, data });
});

/* ---------- Admin ---------- */

export const adminListAreas = asyncHandler(async (req: Request, res: Response) => {
  const q = listAreaQuerySchema.parse(req.query);

  const filter: Record<string, unknown> = {};
  if (q.status !== "all") filter.isActive = q.status === "active";
  if (q.city) filter.city = exactCI(q.city);
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), "i");
    filter.$or = [{ name: rx }, { city: rx }];
  }

  const sortMap = {
    newest: { createdAt: -1 },
    oldest: { createdAt: 1 },
    name: { name: 1 },
    city: { city: 1, name: 1 },
  } as const;

  const [data, total] = await Promise.all([
    Area.find(filter)
      .sort(sortMap[q.sort])
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .lean(),
    Area.countDocuments(filter),
  ]);

  res.json({
    success: true,
    data,
    meta: { page: q.page, limit: q.limit, total, totalPages: Math.ceil(total / q.limit) },
  });
});

export const adminGetArea = asyncHandler(async (req: Request, res: Response) => {
  const data = await Area.findById(getId(req)).lean();
  if (!data) throw new ApiError(404, "Area not found");
  const usedInRequests = await RequestModel.countDocuments({ areaId: data._id });
  res.json({ success: true, data: { ...data, usedInRequests } });
});

export const createArea = asyncHandler(async (req: Request, res: Response) => {
  const body = createAreaSchema.parse(req.body);
  await assertAreaFree(body.name, body.city);
  const data = await Area.create(body);
  res.status(201).json({ success: true, message: "Area created", data });
});

export const updateArea = asyncHandler(async (req: Request, res: Response) => {
  const id = getId(req);
  const body = updateAreaSchema.parse(req.body);

  const current = await Area.findById(id).lean();
  if (!current) throw new ApiError(404, "Area not found");

  if (body.name || body.city) {
    await assertAreaFree(body.name ?? current.name, body.city ?? current.city, id);
  }

  const data = await Area.findByIdAndUpdate(id, body, { new: true, runValidators: true }).lean();
  res.json({ success: true, message: "Area updated", data });
});

// Unused area -> deleted. Already used in a request -> deactivated (history stays intact).
export const deleteArea = asyncHandler(async (req: Request, res: Response) => {
  const id = getId(req);
  const area = await Area.findById(id);
  if (!area) throw new ApiError(404, "Area not found");

  const used = await RequestModel.exists({ areaId: area._id });
  if (used) {
    area.isActive = false;
    await area.save();
    return res.json({
      success: true,
      deactivated: true,
      message: "Area is used in existing requests, so it was deactivated instead of deleted",
    });
  }

  await area.deleteOne();
  res.json({ success: true, deleted: true, message: "Area deleted" });
});