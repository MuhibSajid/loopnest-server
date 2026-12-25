import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import { connectDB } from "./config/db.js";
import { notFound, errorHandler } from "./middlewares/errorHandler.js";
import categoryRoutes from "./routes/category.routes.js";
import areaRoutes from "./routes/area.routes.js";
import operatorRoutes from "./routes/operator.routes.js";
import requestRoutes from "./routes/request.routes.js";
import workflowRoutes from "./routes/workflow.routes.js";
import paymentRoutes from "./routes/payment.routes.js";
import miscRoutes from "./routes/misc.routes.js";
import aiRoutes from "./routes/ai.routes.js";

const app = express();

app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_URL }));
app.use(express.json());
app.use(morgan("dev"));
app.use(async (_req, _res, next) => {
  await connectDB();
  next();
});

app.get("/", (_req, res) => {
  res.send("LoopNest API is running");
});

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, name: "LoopNest API" });
});

app.use("/api", categoryRoutes);
app.use("/api", areaRoutes);
app.use("/api", operatorRoutes);
app.use("/api", requestRoutes);
app.use("/api", workflowRoutes);
app.use("/api", paymentRoutes);
app.use("/api", miscRoutes);
app.use("/api", aiRoutes);

// নতুন রুট এই লাইনের উপরে যোগ হবে
app.use(notFound);
app.use(errorHandler);

// Vercel app-টি export হিসেবে নেয়, লোকালে port-এ চলে
if (!process.env.VERCEL) {
  const port = Number(process.env.PORT) || 5000;
  app.listen(port, () => console.log(`API running on http://localhost:${port}`));
}

export default app;