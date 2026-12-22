import { randomBytes } from "node:crypto";
import type { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";
import { Area, Category, Request as RequestModel } from "../models/index.js";
import { createRequestSchema } from "../validators/request.validator.js";

const round2 = (n: number) => Math.round(n * 100) / 100;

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

  res.status(201).json({ success: true, message: "Pickup request created", data });
});
