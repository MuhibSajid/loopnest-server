import { Router } from "express";
import { verifyToken, requireRole } from "../middlewares/auth.js";
import * as c from "../controllers/workflow.controller.js";

const router = Router();
const admin = [verifyToken, requireRole("admin")];
const operator = [verifyToken, requireRole("operator")];

router.get("/admin/requests", ...admin, c.list);
router.get("/admin/requests/:id", ...admin, c.details);
router.patch("/admin/requests/:id/cancel", ...admin, c.cancel);
router.patch("/admin/requests/:id/reject", ...admin, c.reject);
router.patch("/admin/requests/:id/assign", ...admin, c.assign);

router.get("/operator/requests", ...operator, c.list);
router.get("/operator/requests/:id", ...operator, c.details);
router.patch("/operator/requests/:id/schedule", ...operator, c.schedule);
router.patch("/operator/requests/:id/collect", ...operator, c.collect);
router.patch("/operator/requests/:id/request-payment", ...operator, c.requestPayment);
router.patch("/operator/requests/:id/recycle", ...operator, c.recycle);

export default router;