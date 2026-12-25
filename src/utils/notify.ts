import mongoose from "mongoose";
import { Notification } from "../models/index.js";

type Doc = { _id: unknown; requestNo: string; status: string; customerId: string; operatorId?: string | null };

// নোটিফিকেশন ব্যর্থ হলেও মূল কাজ আটকাবে না
export async function notifyStatus(doc: Doc) {
  const users = [doc.customerId];
  if (doc.operatorId && ["APPROVED", "SCHEDULED", "PAID"].includes(doc.status)) users.push(doc.operatorId);
  const label = doc.status.replaceAll("_", " ").toLowerCase();
  await Notification.insertMany(
    users.map((userId) => ({
      userId, type: doc.status, title: "Request update",
      message: `${doc.requestNo} is now ${label}`, requestId: doc._id,
    }))
  ).catch((e) => console.error("Notification failed:", e.message));
}

// নতুন রিকোয়েস্ট এলে সব Admin জানবে
export async function notifyAdmins(doc: { _id: unknown; requestNo: string; customerName: string }) {
  try {
    const admins = await mongoose.connection
      .collection("user")
      .find({ role: "admin", isActive: { $ne: false } }, { projection: { _id: 1 } })
      .toArray();
    if (!admins.length) return;
    await Notification.insertMany(
      admins.map((a) => ({
        userId: String(a._id), type: "REQUESTED", title: "New collection request",
        message: `${doc.requestNo} from ${doc.customerName}`, requestId: doc._id,
      }))
    );
  } catch (e) {
    console.error("Notification failed:", (e as Error).message);
  }
}