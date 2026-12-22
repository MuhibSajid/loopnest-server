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
