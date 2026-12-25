import { randomBytes } from "node:crypto";
import type { Request, Response } from "express";
import { isValidObjectId } from "mongoose";
import { asyncHandler } from "../utils/asyncHandler.js";
import { notifyStatus } from "../utils/notify.js";
import { ApiError } from "../utils/ApiError.js";
import { Payment, Request as Pickup } from "../models/index.js";

function config() {
  const { SSL_STORE_ID, SSL_STORE_PASSWORD, SSL_IS_LIVE, SERVER_URL, RENDER_EXTERNAL_URL, CLIENT_URL, VERCEL_PROJECT_PRODUCTION_URL } = process.env;
  if (!SSL_STORE_ID || !SSL_STORE_PASSWORD) throw new ApiError(503, "Payment gateway is not configured");
  return {
    storeId: SSL_STORE_ID,
    password: SSL_STORE_PASSWORD,
    gateway: SSL_IS_LIVE === "true" ? "https://securepay.sslcommerz.com" : "https://sandbox.sslcommerz.com",
    server: SERVER_URL || RENDER_EXTERNAL_URL || (VERCEL_PROJECT_PRODUCTION_URL && `https://${VERCEL_PROJECT_PRODUCTION_URL}`) || `http://localhost:${process.env.PORT || 5000}`,
    client: CLIENT_URL,
  };
}

export const createSession = asyncHandler(async (req: Request, res: Response) => {
  const rid = String(req.params.id);
  if (!isValidObjectId(rid)) throw new ApiError(400, "Invalid request id");
  const doc = await Pickup.findOne({ _id: rid, customerId: req.user!.id }).lean();
  if (!doc) throw new ApiError(404, "Request not found");
  if (doc.status !== "AWAITING_PAYMENT" || !doc.finalFee) throw new ApiError(409, "This request is not ready for payment");

  if (await Payment.exists({ requestId: doc._id, status: "PAID" }))
    throw new ApiError(409, "This request is already paid");

  // ১০ মিনিটের ভেতরে আবার Pay চাপলে নতুন সেশন না খুলে আগেরটাই ফেরত যায়
  const open = await Payment.findOne({
    requestId: doc._id,
    status: "PENDING",
    amount: doc.finalFee,
    gatewayUrl: { $exists: true },
    createdAt: { $gte: new Date(Date.now() - 10 * 60_000) },
  }).sort({ createdAt: -1 }).lean();
  if (open) {
    res.json({ success: true, data: { url: open.gatewayUrl, transactionId: open.transactionId } });
    return;
  }

  const c = config();
  const transactionId = `TX-${Date.now()}-${randomBytes(4).toString("hex")}`;
  await Payment.create({
    requestId: doc._id, requestNo: doc.requestNo, customerId: doc.customerId,
    transactionId, amount: doc.finalFee,
  });

  const form = new URLSearchParams({
    store_id: c.storeId, store_passwd: c.password,
    total_amount: doc.finalFee.toFixed(2), currency: "BDT", tran_id: transactionId,
    success_url: `${c.server}/api/payments/success`,
    fail_url: `${c.server}/api/payments/fail`,
    cancel_url: `${c.server}/api/payments/cancel`,
    ipn_url: `${c.server}/api/payments/ipn`,
    cus_name: doc.customerName, cus_email: doc.customerEmail,
    cus_phone: doc.customerPhone || "01700000000",
    cus_add1: doc.pickupAddress, cus_city: doc.areaName, cus_country: "Bangladesh",
    shipping_method: "NO", product_name: doc.requestNo,
    product_category: "service", product_profile: "general",
  });

  const reply = await fetch(`${c.gateway}/gwprocess/v4/api.php`, { method: "POST", body: form });
  const data = (await reply.json()) as { status?: string; GatewayPageURL?: string; failedreason?: string };
  if (data.status !== "SUCCESS" || !data.GatewayPageURL)
    throw new ApiError(502, data.failedreason || "Could not start the payment");

  await Payment.updateOne({ transactionId }, { $set: { gatewayUrl: data.GatewayPageURL } });
  await Pickup.updateOne({ _id: doc._id, status: "AWAITING_PAYMENT" }, { $set: { paymentStatus: "PENDING" } });
  res.json({ success: true, data: { url: data.GatewayPageURL, transactionId } });
});

// gateway-এর পাঠানো তথ্যে ভরসা না করে validation API দিয়ে যাচাই
async function verifyAndSettle(body: Record<string, string>) {
  const payment = await Payment.findOne({ transactionId: String(body?.tran_id ?? "") });
  if (!payment) return false;
  if (payment.status !== "PAID") {
    if (!body.val_id) return false;
    const c = config();
    const query = new URLSearchParams({ val_id: body.val_id, store_id: c.storeId, store_passwd: c.password, format: "json" });
    const reply = await fetch(`${c.gateway}/validator/api/validationserverAPI.php?${query}`);
    const v = (await reply.json()) as Record<string, string>;
    const ok =
      (v.status === "VALID" || v.status === "VALIDATED") &&
      v.tran_id === payment.transactionId &&
      v.currency_type === "BDT" &&
      Math.abs(Number(v.currency_amount) - payment.amount) < 0.01;
    if (!ok) return false;
    const details = { method: v.card_type, gatewayResponse: v, paidAt: new Date() };
    try {
      await Payment.updateOne({ _id: payment._id, status: { $ne: "PAID" } }, { $set: { status: "PAID", ...details } });
    } catch (err) {
      if ((err as { code?: number }).code !== 11000) throw err;
      // আরেকটা পেমেন্ট আগেই PAID: এটা রিফান্ডের জন্য আলাদা করে রাখা হয়
      await Payment.updateOne({ _id: payment._id }, { $set: { status: "DUPLICATE", ...details } });
    }
  }
  // বারবার callback এলেও রিকোয়েস্ট একবারই PAID হয়
  const paidRequest = await Pickup.findOneAndUpdate(
    { _id: payment.requestId, status: "AWAITING_PAYMENT" },
    { $set: { status: "PAID", paymentStatus: "PAID" } },
    { returnDocument: "after" }
  );
  if (paidRequest) await notifyStatus(paidRequest);
  return true;
}

const back = (res: Response, result: string, tran: unknown) =>
  res.redirect(303, `${process.env.CLIENT_URL}/payment/${result}?tran_id=${encodeURIComponent(String(tran ?? ""))}`);

export const success = asyncHandler(async (req: Request, res: Response) => {
  const ok = await verifyAndSettle(req.body);
  back(res, ok ? "success" : "fail", req.body?.tran_id);
});

export const ipn = asyncHandler(async (req: Request, res: Response) => {
  res.json({ success: await verifyAndSettle(req.body) });
});

const closeAs = (status: "FAILED" | "CANCELLED", page: string) =>
  asyncHandler(async (req: Request, res: Response) => {
    const payment = await Payment.findOneAndUpdate(
      { transactionId: String(req.body?.tran_id ?? ""), status: "PENDING" },
      { $set: { status } }
    );
    if (payment)
      await Pickup.updateOne({ _id: payment.requestId, status: "AWAITING_PAYMENT" }, { $set: { paymentStatus: "FAILED" } });
    back(res, page, req.body?.tran_id);
  });

export const fail = closeAs("FAILED", "fail");
export const cancel = closeAs("CANCELLED", "cancel");

export const myPayments = asyncHandler(async (req: Request, res: Response) => {
  const data = await Payment.find({ customerId: req.user!.id }).select("-gatewayResponse -gatewayUrl").sort({ createdAt: -1 }).lean();
  res.json({ success: true, data });
});