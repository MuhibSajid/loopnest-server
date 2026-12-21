import { Router } from "express";
import { verifyToken, requireRole } from "../middlewares/auth.js";
import {
  listActiveCategories,
  getActiveCategory,
  adminListCategories,
  adminGetCategory,
  createCategory,
  updateCategory,
  deleteCategory,
} from "../controllers/category.controller.js";

const router = Router();

// Public
router.get("/categories", listActiveCategories);
router.get("/categories/:id", getActiveCategory);

// Admin only
const admin = [verifyToken, requireRole("admin")];
router.get("/admin/categories", ...admin, adminListCategories);
router.get("/admin/categories/:id", ...admin, adminGetCategory);
router.post("/admin/categories", ...admin, createCategory);
router.patch("/admin/categories/:id", ...admin, updateCategory);
router.delete("/admin/categories/:id", ...admin, deleteCategory);

export default router;