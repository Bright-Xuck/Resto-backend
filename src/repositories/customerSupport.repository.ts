import { prisma } from "../config/prisma.ts";
import type {
	NotificationType,
	SupportTicketCategory,
	SupportTicketStatus,
} from "../generated/prisma/client.ts";

// Notifications, support tickets and the platform settings customers can read.
export const customerSupportRepository = {
	createNotification(data: {
		id: string;
		userId: string;
		type: NotificationType;
		title: string;
		body: string;
		orderId?: string | null;
	}) {
		return prisma.notification.create({ data });
	},

	async listNotifications(
		userId: string,
		unreadOnly: boolean,
		page: number,
		limit: number,
	) {
		const where = {
			userId,
			...(unreadOnly ? { readAt: null } : {}),
		};

		const [notifications, total, unreadCount] = await prisma.$transaction([
			prisma.notification.findMany({
				where,
				orderBy: { createdAt: "desc" },
				skip: (page - 1) * limit,
				take: limit,
				include: { order: { select: { id: true, reference: true } } },
			}),
			prisma.notification.count({ where }),
			prisma.notification.count({ where: { userId, readAt: null } }),
		]);

		return { notifications, total, unreadCount };
	},

	// Returns false when the notification does not exist or belongs to someone else.
	async markNotificationRead(userId: string, notificationId: string) {
		const changed = await prisma.notification.updateMany({
			where: { id: notificationId, userId, readAt: null },
			data: { readAt: new Date() },
		});

		if (changed.count > 0) {
			return true;
		}

		// Already-read notifications still count as found.
		const existing = await prisma.notification.findFirst({
			where: { id: notificationId, userId },
			select: { id: true },
		});

		return Boolean(existing);
	},

	markAllNotificationsRead(userId: string) {
		return prisma.notification.updateMany({
			where: { userId, readAt: null },
			data: { readAt: new Date() },
		});
	},

	createSupportTicket(data: {
		id: string;
		customerId: string;
		orderId?: string | null;
		category: SupportTicketCategory;
		subject: string;
		message: string;
	}) {
		return prisma.supportTicket.create({
			data,
			include: { order: { select: { id: true, reference: true } } },
		});
	},

	async listSupportTickets(
		customerId: string,
		status: SupportTicketStatus | undefined,
		page: number,
		limit: number,
	) {
		const where = {
			customerId,
			...(status ? { status } : {}),
		};

		const [tickets, total] = await prisma.$transaction([
			prisma.supportTicket.findMany({
				where,
				orderBy: { createdAt: "desc" },
				skip: (page - 1) * limit,
				take: limit,
				include: { order: { select: { id: true, reference: true } } },
			}),
			prisma.supportTicket.count({ where }),
		]);

		return { tickets, total };
	},

	findSupportTicket(customerId: string, ticketId: string) {
		return prisma.supportTicket.findFirst({
			where: { id: ticketId, customerId },
			include: { order: { select: { id: true, reference: true, status: true } } },
		});
	},

	findOrderForCustomer(customerId: string, orderId: string) {
		return prisma.order.findFirst({
			where: { id: orderId, customerId },
			select: { id: true, reference: true },
		});
	},

	// Reads the platform settings that are safe to show customers.
	getSettings(keys: string[]) {
		return prisma.platformSetting.findMany({
			where: { key: { in: keys } },
		});
	},
};
