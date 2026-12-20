import { Schema, model } from "mongoose";
import { REQUEST_STATUSES, PAYMENT_STATUSES, PROCESSING_STATUSES } from "../utils/status.js";

const itemSchema = new Schema(
  {
    categoryId: { type: Schema.Types.ObjectId, ref: "Category", required: true },
    categoryName: { type: String, required: true },      // snapshot
    pricePerKg: { type: Number, required: true },        // snapshot, পরে দাম বদলালেও ঠিক থাকবে
    estimatedWeight: { type: Number, required: true, min: 0.1 },
    description: { type: String, default: "" },
    image: { type: String },
    actualWeight: { type: Number, min: 0 },
    recyclableWeight: { type: Number, min: 0 },
    nonRecyclableWeight: { type: Number, min: 0 },
    recyclingCenterId: { type: Schema.Types.ObjectId, ref: "RecyclingCenter" },
    processingNotes: { type: String },
    processingStatus: { type: String, enum: PROCESSING_STATUSES, default: "PENDING" },
  },
  { _id: true }
);

const requestSchema = new Schema(
  {
    requestNo: { type: String, required: true, unique: true },

    // Better Auth-এর user id (string হিসেবে রাখা হচ্ছে)
    customerId: { type: String, required: true, index: true },
    customerName: { type: String, required: true },
    customerEmail: { type: String, required: true },
    customerPhone: { type: String },
    operatorId: { type: String, index: true },
    operatorName: { type: String },

    items: { type: [itemSchema], validate: (v: unknown[]) => v.length > 0 },

    pickupAddress: { type: String, required: true },
    areaId: { type: Schema.Types.ObjectId, ref: "Area", required: true },
    areaName: { type: String, required: true },
    preferredDate: { type: Date, required: true },
    preferredTimeSlot: { type: String, required: true },
    instructions: { type: String, default: "" },

    scheduledDate: { type: Date },
    scheduledTimeSlot: { type: String },

    status: { type: String, enum: REQUEST_STATUSES, default: "REQUESTED", index: true },
    paymentStatus: { type: String, enum: PAYMENT_STATUSES, default: "UNPAID" },

    estimatedFee: { type: Number, required: true, min: 0 },
    finalFee: { type: Number, min: 0 },

    rejectionReason: { type: String },
    collectionNotes: { type: String },
    collectionProofImages: { type: [String], default: [] },
    collectedAt: { type: Date },
    completedAt: { type: Date },
  },
  { timestamps: true }
);

export const Request = model("Request", requestSchema);