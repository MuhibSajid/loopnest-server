import { Router } from "express";
import { verifyToken, requireRole } from "../middlewares/auth.js";
import * as c from "../controllers/misc.controller.js";

const router = Router();
const admin = [verifyToken, requireRole("admin")];

router.get("/notifications", verifyToken, c.notifications);
router.patch("/notifications/read-all", verifyToken, c.readAll);
router.patch("/notifications/:id/read", verifyToken, c.readOne);
router.get("/profile", verifyToken, c.getProfile);
router.patch("/profile", verifyToken, c.updateProfile);
router.get("/stats", verifyToken, c.stats);
router.get("/admin/recycling-centers", ...admin, c.listCenters);
router.post("/admin/recycling-centers", ...admin, c.createCenter);
router.patch("/admin/recycling-centers/:id", ...admin, c.updateCenter);
router.delete("/admin/recycling-centers/:id", ...admin, c.deleteCenter);
router.get("/operator/recycling-centers", verifyToken, requireRole("operator"), c.listCenters);

export default router;
