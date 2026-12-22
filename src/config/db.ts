import mongoose from "mongoose";

let pending: Promise<typeof mongoose> | null = null;

// serverless-এ একই সংযোগ বারবার ব্যবহার হয়
export async function connectDB() {
  if (mongoose.connection.readyState === 1) return;
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set");
  pending ??= mongoose.connect(uri).catch((err) => {
    pending = null;
    throw err;
  });
  await pending;
}
