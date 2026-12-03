import type { Request, Response } from "express";
import {
	createSupportTicket,
	getPolicy,
	getSupportContact,
	getSupportTicket,
	listNotifications,
	listPolicies,
	listSupportTickets,
	markAllNotificationsRead,
	markNotificationRead,
} from "../services/customerSupport.service.ts";
import {
	idParamSchema,
	notificationListQuerySchema,
	paginationSchema,
	policyParamSchema,
	supportCreateSchema,
	supportListQuerySchema,
} from "../validations/customer.validation.ts";

// GET /api/notifications - lists the customer's notifications.
export async function getMyNotifications(req: Request, res: Response) {
	const query = notificationListQuerySchema.safeParse(req.query);

	if (!query.success) {
		res.status(400).json({ message: query.error.issues[0]?.message });
		return;
	}

	try {
		const response = await listNotifications(
			req.user!.sub,
			query.data.unread === "true",
			query.data.page,
			query.data.limit,
		);

		res.status(200).json({
			notifications: response.notifications,
			total: response.total,
			unreadCount: response.unreadCount,
			page: response.page,
			limit: response.limit,
			totalPages: response.totalPages,
		});
	} catch (error) {
		console.error(error);
		res.status(500).json({ message: "We could not load your notifications. Please try again." });
	}
}

// PATCH /api/notifications/:id/read - marks one notification as read.
export async function markMyNotificationRead(req: Request, res: Response) {
	const params = idParamSchema.safeParse(req.params);

	if (!params.success) {
		res.status(400).json({ message: params.error.issues[0]?.message });
		return;
	}

	try {
		const response = await markNotificationRead(req.user!.sub, params.data.id);

		if (!response.ok) {
			res.status(response.status).json({ message: response.message });
			return;
		}

		res.status(200).json({ message: "Notification marked as read." });
	} catch (error) {
		console.error(error);
		res.status(500).json({ message: "We could not update that notification. Please try again." });
	}
}

// POST /api/notifications/read-all - marks every notification as read.
export async function markAllMyNotificationsRead(req: Request, res: Response) {
	try {
		const response = await markAllNotificationsRead(req.user!.sub);

		res.status(200).json({
			message: "All notifications are marked as read.",
			updated: response.updated,
		});
	} catch (error) {
		console.error(error);
		res.status(500).json({ message: "We could not update your notifications. Please try again." });
	}
}

// GET /api/support/contact - returns the support phone, email and hours.
export async function getSupportContactInfo(req: Request, res: Response) {
	try {
		const response = await getSupportContact();

		res.status(200).json({ contact: response.contact });
	} catch (error) {
		console.error(error);
		res.status(500).json({ message: "We could not load the support details. Please try again." });
	}
}

// POST /api/support - opens a support ticket.
export async function createMySupportTicket(req: Request, res: Response) {
	const body = supportCreateSchema.safeParse(req.body);

	if (!body.success) {
		res.status(400).json({ message: body.error.issues[0]?.message });
		return;
	}

	try {
		const response = await createSupportTicket(req.user!.sub, body.data);

		if (!response.ok) {
			res.status(response.status).json({ message: response.message });
			return;
		}

		res.status(201).json({
			message: "Your support ticket was created. Our team will get back to you.",
			ticket: response.ticket,
		});
	} catch (error) {
		console.error(error);
		res.status(500).json({ message: "We could not create that ticket. Please try again." });
	}
}

// GET /api/support - lists the customer's support tickets.
export async function getMySupportTickets(req: Request, res: Response) {
	const query = supportListQuerySchema.safeParse(req.query);

	if (!query.success) {
		res.status(400).json({ message: query.error.issues[0]?.message });
		return;
	}

	try {
		const response = await listSupportTickets(
			req.user!.sub,
			query.data.status,
			query.data.page,
			query.data.limit,
		);

		res.status(200).json({
			tickets: response.tickets,
			total: response.total,
			page: response.page,
			limit: response.limit,
			totalPages: response.totalPages,
		});
	} catch (error) {
		console.error(error);
		res.status(500).json({ message: "We could not load your tickets. Please try again." });
	}
}

// GET /api/support/:id - returns one of the customer's support tickets.
export async function getMySupportTicketById(req: Request, res: Response) {
	const params = idParamSchema.safeParse(req.params);

	if (!params.success) {
		res.status(400).json({ message: params.error.issues[0]?.message });
		return;
	}

	try {
		const response = await getSupportTicket(req.user!.sub, params.data.id);

		if (!response.ok) {
			res.status(response.status).json({ message: response.message });
			return;
		}

		res.status(200).json({ ticket: response.ticket });
	} catch (error) {
		console.error(error);
		res.status(500).json({ message: "We could not load that ticket. Please try again." });
	}
}

// GET /api/policies - lists the available policy pages.
export async function getPolicies(req: Request, res: Response) {
	const response = listPolicies();

	res.status(200).json({ policies: response.policies });
}

// GET /api/policies/:slug - returns one policy page.
export async function getPolicyBySlug(req: Request, res: Response) {
	const params = policyParamSchema.safeParse(req.params);

	if (!params.success) {
		res.status(400).json({ message: params.error.issues[0]?.message });
		return;
	}

	const response = getPolicy(params.data.slug);

	if (!response) {
		res.status(404).json({ message: "That policy does not exist." });
		return;
	}

	res.status(200).json({ policy: response.policy });
}
