import { Router } from "express";
import { verifyToken, requireRole } from "../middlewares/auth.js";
import {
  createRequest,
  listMyRequests,
  getMyRequest,
  cancelMyRequest,
} from "../controllers/request.controller.js";

const router = Router();

// Customer only
const customer = [verifyToken, requireRole("customer")];
router.post("/requests", ...customer, createRequest);
router.get("/requests/my", ...customer, listMyRequests);
router.get("/requests/my/:id", ...customer, getMyRequest);
router.patch("/requests/my/:id/cancel", ...customer, cancelMyRequest);

export default router;