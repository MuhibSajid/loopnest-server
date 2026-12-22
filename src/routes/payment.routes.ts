import express, { Router } from "express";
import { verifyToken, requireRole } from "../middlewares/auth.js";
import * as c from "../controllers/payment.controller.js";

const router = Router();
const customer = [verifyToken, requireRole("customer")];
const form = express.urlencoded({ extended: false });

router.post("/requests/my/:id/pay", ...customer, c.createSession);
router.get("/payments/my", ...customer, c.myPayments);

// SSLCommerz callback (টোকেন থাকে না)
router.post("/payments/success", form, c.success);
router.post("/payments/fail", form, c.fail);
router.post("/payments/cancel", form, c.cancel);
router.post("/payments/ipn", form, c.ipn);

export default router;