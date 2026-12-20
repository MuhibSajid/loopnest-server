import { Schema, model } from "mongoose";

const paymentSchema = new Schema(
  {
    requestId: { type: Schema.Types.ObjectId, ref: "Request", required: true, index: true },
    requestNo: { type: String, required: true },
    customerId: { type: String, required: true, index: true },
    transactionId: { type: String, required: true, unique: true },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: "BDT" },
    method: { type: String },
    status: { type: String, enum: ["PENDING", "PAID", "FAILED", "CANCELLED"], default: "PENDING" },
    gatewayResponse: { type: Schema.Types.Mixed },
    paidAt: { type: Date },
  },
  { timestamps: true }
);

export const Payment = model("Payment", paymentSchema);