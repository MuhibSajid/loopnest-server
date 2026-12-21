import type { Request, Response } from "express";
import { isValidObjectId } from "mongoose";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";
import { Category, Request as RequestModel } from "../models/index.js";
import {
  createCategorySchema,
  updateCategorySchema,
  listCategoryQuerySchema,
} from "../validators/category.validator.js";

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function getId(req: Request): string {
  const id = String(req.params.id);
  if (!isValidObjectId(id)) throw new ApiError(400, "Invalid category id");
  return id;
}

async function assertNameFree(name: string, exceptId?: string) {
  const found = await Category.findOne({
    name: new RegExp(`^${escapeRegex(name)}$`, "i"),
    ...(exceptId ? { _id: { $ne: exceptId } } : {}),
  }).lean();
  if (found) throw new ApiError(409, "A category with this name already exists");
}

/* ---------- Public (no login) ---------- */

export const listActiveCategories = asyncHandler(async (_req: Request, res: Response) => {
  const data = await Category.find({ isActive: true }).sort({ name: 1 }).lean();
  res.json({ success: true, data });
});

export const getActiveCategory = asyncHandler(async (req: Request, res: Response) => {
  const data = await Category.findOne({ _id: getId(req), isActive: true }).lean();
  if (!data) throw new ApiError(404, "Category not found");
  res.json({ success: true, data });
});

/* ---------- Admin ---------- */

export const adminListCategories = asyncHandler(async (req: Request, res: Response) => {
  const q = listCategoryQuerySchema.parse(req.query);

  const filter: Record<string, unknown> = {};
  if (q.status !== "all") filter.isActive = q.status === "active";
  if (q.search) filter.name = new RegExp(escapeRegex(q.search), "i");

  const sortMap = {
    newest: { createdAt: -1 },
    oldest: { createdAt: 1 },
    name: { name: 1 },
    price_asc: { pricePerKg: 1 },
    price_desc: { pricePerKg: -1 },
  } as const;

  const [data, total] = await Promise.all([
    Category.find(filter)
      .sort(sortMap[q.sort])
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .lean(),
    Category.countDocuments(filter),
  ]);

  res.json({
    success: true,
    data,
    meta: { page: q.page, limit: q.limit, total, totalPages: Math.ceil(total / q.limit) },
  });
});

export const adminGetCategory = asyncHandler(async (req: Request, res: Response) => {
  const data = await Category.findById(getId(req)).lean();
  if (!data) throw new ApiError(404, "Category not found");
  const usedInRequests = await RequestModel.countDocuments({ "items.categoryId": data._id });
  res.json({ success: true, data: { ...data, usedInRequests } });
});

export const createCategory = asyncHandler(async (req: Request, res: Response) => {
  const body = createCategorySchema.parse(req.body);
  await assertNameFree(body.name);
  const data = await Category.create(body);
  res.status(201).json({ success: true, message: "Category created", data });
});

export const updateCategory = asyncHandler(async (req: Request, res: Response) => {
  const id = getId(req);
  const body = updateCategorySchema.parse(req.body);
  if (body.name) await assertNameFree(body.name, id);

  const data = await Category.findByIdAndUpdate(id, body, { new: true, runValidators: true }).lean();
  if (!data) throw new ApiError(404, "Category not found");
  res.json({ success: true, message: "Category updated", data });
});

// Unused category -> deleted. Already used in a request -> deactivated (history stays intact).
export const deleteCategory = asyncHandler(async (req: Request, res: Response) => {
  const id = getId(req);
  const category = await Category.findById(id);
  if (!category) throw new ApiError(404, "Category not found");

  const used = await RequestModel.exists({ "items.categoryId": category._id });
  if (used) {
    category.isActive = false;
    await category.save();
    return res.json({
      success: true,
      deactivated: true,
      message: "Category is used in existing requests, so it was deactivated instead of deleted",
    });
  }

  await category.deleteOne();
  res.json({ success: true, deleted: true, message: "Category deleted" });
});