import { Router } from "express";
import { verifyToken, requireRole } from "../middlewares/auth.js";
import {
  listOperators,
  getOperator,
  updateOperator,
  deleteOperator,
} from "../controllers/operator.controller.js";

const router = Router();

// Creating operators happens in Next.js (needs Better Auth password hashing)
const admin = [verifyToken, requireRole("admin")];
router.get("/admin/operators", ...admin, listOperators);
router.get("/admin/operators/:id", ...admin, getOperator);
router.patch("/admin/operators/:id", ...admin, updateOperator);
router.delete("/admin/operators/:id", ...admin, deleteOperator);

export default router;