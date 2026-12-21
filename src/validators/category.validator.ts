import { z } from "zod";

// Plain fields, no defaults here, so partial updates never overwrite existing data
const fields = {
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(60),
  description: z.string().trim().min(5, "Description is too short").max(500),
  image: z.string().trim().url("Image must be a valid URL"),
  pricePerKg: z.coerce.number().min(0, "Price cannot be negative").max(100000),
  examples: z.array(z.string().trim().min(1).max(60)).max(20),
  isActive: z.boolean(),
};

export const createCategorySchema = z.object({
  ...fields,
  examples: fields.examples.default([]),
  isActive: fields.isActive.default(true),
});

export const updateCategorySchema = z
  .object(fields)
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: "Provide at least one field to update" });

export const listCategoryQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().optional(),
  status: z.enum(["all", "active", "inactive"]).default("all"),
  sort: z.enum(["newest", "oldest", "name", "price_asc", "price_desc"]).default("newest"),
});