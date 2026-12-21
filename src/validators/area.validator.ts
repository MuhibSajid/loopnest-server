import { z } from "zod";

// Plain fields, no defaults here, so partial updates never overwrite existing data
const fields = {
  name: z.string().trim().min(2, "Area name must be at least 2 characters").max(80),
  city: z.string().trim().min(2, "City must be at least 2 characters").max(80),
  description: z.string().trim().max(300),
  isActive: z.boolean(),
};

export const createAreaSchema = z.object({
  ...fields,
  description: fields.description.default(""),
  isActive: fields.isActive.default(true),
});

export const updateAreaSchema = z
  .object(fields)
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: "Provide at least one field to update" });

export const listAreaQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().optional(),
  city: z.string().trim().optional(),
  status: z.enum(["all", "active", "inactive"]).default("all"),
  sort: z.enum(["newest", "oldest", "name", "city"]).default("city"),
});

export const publicAreaQuerySchema = z.object({
  city: z.string().trim().optional(),
});