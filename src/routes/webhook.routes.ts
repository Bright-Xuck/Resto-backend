import { Router } from "express";
import { receiveFapshiWebhook } from "../controllers/webhook.controller.ts";

const router = Router();

// Fapshi calls this URL when a payment becomes successful, failed or expired.
router.post("/fapshi/payment", receiveFapshiWebhook);

export default router;
