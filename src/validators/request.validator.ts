import { z } from "zod";
import { REQUEST_STATUSES } from "../utils/status.js";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");

// বাংলাদেশ সময় (UTC+6) অনুযায়ী আজকের তারিখ
const todayInDhaka = () => new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString().slice(0, 10);

const itemInput = z.object({
  categoryId: objectId,
  estimatedWeight: z.number().min(0.1, "Weight must be at least 0.1 kg").max(1000),
  description: z.string().trim().max(300).default(""),
  image: z.url().optional(),
});

export const createRequestSchema = z.object({
  items: z.array(itemInput).min(1, "Add at least one item").max(10),
  areaId: objectId,
  pickupAddress: z.string().trim().min(5, "Pickup address is too short").max(250),
  preferredDate: z.iso
    .date("Use the YYYY-MM-DD format")
    .refine((d) => d >= todayInDhaka(), "Preferred date cannot be in the past"),
  preferredTimeSlot: z.string().trim().min(3).max(40),
  instructions: z.string().trim().max(500).default(""),
  customerPhone: z.string().trim().min(6).max(20).optional(),
});
export const listMyRequestsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().max(50).optional(),
  status: z.enum(REQUEST_STATUSES).optional(),
  sort: z.enum(["newest", "oldest"]).default("newest"),
});