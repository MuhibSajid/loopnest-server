import { Schema, model } from "mongoose";

const centerSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, unique: true },
    location: { type: String, required: true, trim: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export const RecyclingCenter = model("RecyclingCenter", centerSchema);