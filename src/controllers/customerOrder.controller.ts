import type { Request, Response } from "express";
import {
	cancelOrder,
	checkout,
	getOrder,
	getReceipt,
	listOrders,
	listPayments,
	verifyPayment,
} from "../services/customerOrder.service.ts";
import {
	checkoutSchema,
	idParamSchema,
	orderCancelSchema,
	orderListQuerySchema,
	paymentListQuerySchema,
} from "../validations/customer.validation.ts";

// POST /api/checkout - places an order and starts the online payment.
export async function checkoutCart(req: Request, res: Response) {
	const body = checkoutSchema.safeParse(req.body);

	if (!body.success) {
		res.status(400).json({ message: body.error.issues[0]?.message });
		return;
	}

	try {
		// requireIdempotency has already rejected a missing header, so it is safe
		// to pass the key to the service. The key becomes the Fapshi externalId.
		const response = await checkout(
			req.user!.sub,
			req.header("Idempotency-Key")!,
			body.data,
		);

		if (!response.ok) {
			res.status(response.status).json({
				message: response.message,
				...(response.code ? { code: response.code } : {}),
				...(response.details ? { details: response.details } : {}),
			});
			return;
		}

		let message = "Order created. Open the payment link to pay.";

		if (response.reused) {
			message =
				response.paymentMode === "MOCK"
					? "This order was already placed."
					: "This checkout was already started. Use the same payment link.";
		} else if (response.paymentMode === "MOCK") {
			message = "Order placed. The payment was completed in mock mode.";
		}

		res.status(201).json({
			message,
			order: response.order,
			payment: response.payment,
			paymentLink: response.paymentLink,
			reused: response.reused,
		});
	} catch (error) {
		console.error(error);
		res.status(500).json({ message: "We could not place your order. Please try again." });
	}
}

// GET /api/orders - lists the customer's order history.
export async function getMyOrders(req: Request, res: Response) {
	const query = orderListQuerySchema.safeParse(req.query);

	if (!query.success) {
		res.status(400).json({ message: query.error.issues[0]?.message });
		return;
	}

	try {
		const response = await listOrders(
			req.user!.sub,
			query.data.status,
			query.data.page,
			query.data.limit,
		);

		res.status(200).json({
			orders: response.orders,
			total: response.total,
			page: response.page,
			limit: response.limit,
			totalPages: response.totalPages,
		});
	} catch (error) {
		console.error(error);
		res.status(500).json({ message: "We could not load your orders. Please try again." });
	}
}

// GET /api/orders/:id - returns one order with its tracking timeline.
export async function getMyOrderById(req: Request, res: Response) {
	const params = idParamSchema.safeParse(req.params);

	if (!params.success) {
		res.status(400).json({ message: params.error.issues[0]?.message });
		return;
	}

	try {
		const response = await getOrder(req.user!.sub, params.data.id);

		if (!response.ok) {
			res.status(response.status).json({ message: response.message });
			return;
		}

		res.status(200).json({ order: response.order });
	} catch (error) {
		console.error(error);
		res.status(500).json({ message: "We could not load that order. Please try again." });
	}
}

// POST /api/orders/:id/cancel - cancels an order before it is accepted.
export async function cancelMyOrder(req: Request, res: Response) {
	const params = idParamSchema.safeParse(req.params);
	const body = orderCancelSchema.safeParse(req.body);

	if (!params.success) {
		res.status(400).json({ message: params.error.issues[0]?.message });
		return;
	}

	if (!body.success) {
		res.status(400).json({ message: body.error.issues[0]?.message });
		return;
	}

	try {
		const response = await cancelOrder(req.user!.sub, params.data.id, body.data.reason);

		if (!response.ok) {
			res.status(response.status).json({ message: response.message });
			return;
		}

		res.status(200).json({
			message: response.message,
			order: response.order,
			refundPending: response.refundPending,
		});
	} catch (error) {
		console.error(error);
		res.status(500).json({ message: "We could not cancel that order. Please try again." });
	}
}

// GET /api/payments - lists the customer's payment history.
export async function getMyPayments(req: Request, res: Response) {
	const query = paymentListQuerySchema.safeParse(req.query);

	if (!query.success) {
		res.status(400).json({ message: query.error.issues[0]?.message });
		return;
	}

	try {
		const response = await listPayments(
			req.user!.sub,
			query.data.state,
			query.data.page,
			query.data.limit,
		);

		res.status(200).json({
			payments: response.payments,
			total: response.total,
			page: response.page,
			limit: response.limit,
			totalPages: response.totalPages,
		});
	} catch (error) {
		console.error(error);
		res.status(500).json({ message: "We could not load your payments. Please try again." });
	}
}

// GET /api/payments/:id/receipt - returns a receipt for one payment.
export async function getMyPaymentReceipt(req: Request, res: Response) {
	const params = idParamSchema.safeParse(req.params);

	if (!params.success) {
		res.status(400).json({ message: params.error.issues[0]?.message });
		return;
	}

	try {
		const response = await getReceipt(req.user!.sub, params.data.id);

		if (!response.ok) {
			res.status(response.status).json({ message: response.message });
			return;
		}

		res.status(200).json({ receipt: response.receipt });
	} catch (error) {
		console.error(error);
		res.status(500).json({ message: "We could not load that receipt. Please try again." });
	}
}

// POST /api/payments/:id/verify - re-checks a pending payment with Fapshi.
export async function verifyMyPayment(req: Request, res: Response) {
	const params = idParamSchema.safeParse(req.params);

	if (!params.success) {
		res.status(400).json({ message: params.error.issues[0]?.message });
		return;
	}

	try {
		const response = await verifyPayment(req.user!.sub, params.data.id);

		if (!response.ok) {
			res.status(response.status).json({ message: response.message });
			return;
		}

		res.status(200).json({
			message: response.message,
			payment: response.payment,
			order: response.order,
		});
	} catch (error) {
		console.error(error);
		res.status(500).json({ message: "We could not check that payment. Please try again." });
	}
}
