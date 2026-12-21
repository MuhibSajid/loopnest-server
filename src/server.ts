import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import { connectDB } from "./config/db.js";
import { notFound, errorHandler } from "./middlewares/errorHandler.js";
import { verifyToken, requireRole } from "./middlewares/auth.js";
import categoryRoutes from "./routes/category.routes.js";
import areaRoutes from "./routes/area.routes.js";
import operatorRoutes from "./routes/operator.routes.js";

const app = express();

app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_URL }));
app.use(express.json());
app.use(morgan("dev"));

app.get("/", (_req, res) => {
  res.send("LoopNest API is running");
});

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, name: "LoopNest API" });
});

// অস্থায়ী পরীক্ষার রুট (পরে মুছে ফেলব)
app.get("/api/me", verifyToken, (req, res) => {
  res.json({ user: req.user });
});
app.get("/api/admin-only", verifyToken, requireRole("admin"), (_req, res) => {
  res.json({ ok: true });
});

app.use("/api", categoryRoutes);
app.use("/api", areaRoutes);
app.use("/api", operatorRoutes);

// নতুন রুট এই লাইনের উপরে যোগ হবে
app.use(notFound);
app.use(errorHandler);

const port = Number(process.env.PORT) || 5000;

connectDB()
  .then(() => {
    app.listen(port, () => console.log(`API running on http://localhost:${port}`));
  })
  .catch((err) => {
    console.error("DB connection failed:", err.message);
    process.exit(1);
  });