import { Router } from "express";
import { verifyToken, requireRole } from "../middlewares/auth.js";
import {
  listActiveAreas,
  adminListAreas,
  adminGetArea,
  createArea,
  updateArea,
  deleteArea,
} from "../controllers/area.controller.js";

const router = Router();

// Public
router.get("/areas", listActiveAreas);

// Admin only
const admin = [verifyToken, requireRole("admin")];
router.get("/admin/areas", ...admin, adminListAreas);
router.get("/admin/areas/:id", ...admin, adminGetArea);
router.post("/admin/areas", ...admin, createArea);
router.patch("/admin/areas/:id", ...admin, updateArea);
router.delete("/admin/areas/:id", ...admin, deleteArea);

export default router;