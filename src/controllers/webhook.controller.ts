import type { Request, Response } from "express";
import { handleFapshiWebhook } from "../services/customerOrder.service.ts";
import { verifyWebhookSecret } from "../services/fapshi.service.ts";

// POST /api/webhooks/fapshi/payment - receives payment state changes from Fapshi.
// Fapshi sends the same transaction object as the payment-status endpoint and
// authenticates with the static x-wh-secret header set on the dashboard.
export async function receiveFapshiWebhook(req: Request, res: Response) {
	if (!verifyWebhookSecret(req.header("x-wh-secret"))) {
		res.status(401).json({ message: "The webhook secret is missing or invalid." });
		return;
	}

	try {
		const result = await handleFapshiWebhook(req.body as Record<string, unknown>);

		if (!result.ok) {
			res.status(result.status).json({ message: result.message });
			return;
		}

		// Always answer 200 for accepted events so Fapshi does not retry forever.
		res.status(200).json({ message: result.message, ignored: result.ignored });
	} catch (error) {
		console.error(error);
		res.status(500).json({ message: "We could not process the payment webhook." });
	}
}
