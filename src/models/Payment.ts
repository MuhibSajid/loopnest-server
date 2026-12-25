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
    status: { type: String, enum: ["PENDING", "PAID", "FAILED", "CANCELLED", "DUPLICATE"], default: "PENDING" },
    gatewayUrl: { type: String },
    gatewayResponse: { type: Schema.Types.Mixed },
    paidAt: { type: Date },
  },
  { timestamps: true }
);

// একটা রিকোয়েস্টে ডেটাবেস একটার বেশি PAID রেকর্ড নেবে না
paymentSchema.index(
  { requestId: 1 },
  { name: "one_paid_per_request", unique: true, partialFilterExpression: { status: "PAID" } }
);

export const Payment = model("Payment", paymentSchema);