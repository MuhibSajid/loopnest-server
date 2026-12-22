import { Router } from "express";
import { verifyToken, requireRole } from "../middlewares/auth.js";
import { createRequest } from "../controllers/request.controller.js";

const router = Router();

// Customer only
router.post("/requests", verifyToken, requireRole("customer"), createRequest);

export default router;