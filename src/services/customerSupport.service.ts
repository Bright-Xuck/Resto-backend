import { randomUUID } from "node:crypto";
import type { SupportTicketCategory } from "../generated/prisma/client.ts";
import { customerSupportRepository } from "../repositories/customerSupport.repository.ts";
import type { CustomerFailure } from "./customer.types.ts";

// Contact details shown on the help screen. They come from platform settings so
// operations can change them without a deploy.
export async function getSupportContact() {
	const settings = await customerSupportRepository.getSettings([
		"support_phone",
		"support_email",
		"support_hours",
	]);
	const values = new Map(settings.map((setting) => [setting.key, setting.value]));

	return {
		ok: true as const,
		contact: {
			phone: values.get("support_phone") ?? null,
			email: values.get("support_email") ?? null,
			hours: values.get("support_hours") ?? null,
		},
	};
}

// The policy pages are static text for now. Each entry has a stable slug so the
// frontend can link to it directly.
const POLICIES = [
	{
		slug: "terms",
		title: "Terms of Service",
		updatedAt: "2026-12-03",
		sections: [
			{
				heading: "Using Resto",
				body: "Resto connects customers with independent restaurants in Cameroon. You must provide accurate account and delivery details and use the service lawfully.",
			},
			{
				heading: "Orders",
				body: "Each order belongs to one restaurant. Prices, availability and delivery fees are shown before you pay. Once a restaurant accepts an order, contact support to request a cancellation.",
			},
			{
				heading: "Accounts",
				body: "You are responsible for keeping your login details safe. Resto may suspend accounts that break these terms or put other users at risk.",
			},
		],
	},
	{
		slug: "privacy",
		title: "Privacy Policy",
		updatedAt: "2026-12-03",
		sections: [
			{
				heading: "What we collect",
				body: "We collect your name, phone number, email address, saved addresses and order history so we can deliver orders and provide support.",
			},
			{
				heading: "How we use it",
				body: "Your details are shared with the restaurant and rider handling your order. Payment details are processed by our payment provider; Resto does not store card or mobile money credentials.",
			},
			{
				heading: "Your choices",
				body: "You can edit your profile and addresses, and ask support to close your account. Some order and payment records are kept for legal and accounting reasons.",
			},
		],
	},
	{
		slug: "refunds",
		title: "Refund Policy",
		updatedAt: "2026-12-03",
		sections: [
			{
				heading: "Cancellations",
				body: "You can cancel an order before the restaurant accepts it. If you already paid online, the payment is reviewed for a refund.",
			},
			{
				heading: "Failed payments",
				body: "If a payment fails or the payment link expires, the order is cancelled automatically and no money is taken.",
			},
			{
				heading: "Problems with an order",
				body: "If an item is missing or not as described, open a support ticket from the order so our team can investigate and arrange a refund where appropriate.",
			},
		],
	},
	{
		slug: "delivery",
		title: "Delivery Policy",
		updatedAt: "2026-12-03",
		sections: [
			{
				heading: "Delivery areas",
				body: "Restaurants deliver within the radius shown on their page. Delivery is only available when the restaurant offers it.",
			},
			{
				heading: "Landmark notes",
				body: "Every delivery address needs a landmark note because many addresses in Buea are described by nearby landmarks. Riders rely on this note to find you.",
			},
			{
				heading: "Pickup",
				body: "If you choose pickup, collect the order from the restaurant at the address shown on the order. Bring the order reference.",
			},
		],
	},
] as const;

// Lists the policy pages available to customers.
export function listPolicies() {
	return {
		ok: true as const,
		policies: POLICIES.map((policy) => ({
			slug: policy.slug,
			title: policy.title,
			updatedAt: policy.updatedAt,
		})),
	};
}

// Returns one policy page, or null when the slug is unknown.
export function getPolicy(slug: string) {
	const policy = POLICIES.find((entry) => entry.slug === slug);

	return policy ? { ok: true as const, policy } : null;
}

// Lists the customer's in-app notifications with the unread count.
export async function listNotifications(
	userId: string,
	unreadOnly: boolean,
	page: number,
	limit: number,
) {
	const { notifications, total, unreadCount } =
		await customerSupportRepository.listNotifications(userId, unreadOnly, page, limit);

	return {
		ok: true as const,
		notifications,
		total,
		unreadCount,
		page,
		limit,
		totalPages: Math.ceil(total / limit),
	};
}

// Marks one notification as read.
export async function markNotificationRead(
	userId: string,
	notificationId: string,
): Promise<{ ok: true } | CustomerFailure> {
	const found = await customerSupportRepository.markNotificationRead(userId, notificationId);

	if (!found) {
		return { ok: false, status: 404, message: "That notification does not exist." };
	}

	return { ok: true };
}

// Marks every unread notification as read and reports how many changed.
export async function markAllNotificationsRead(userId: string) {
	const result = await customerSupportRepository.markAllNotificationsRead(userId);

	return { ok: true as const, updated: result.count };
}

// Opens a support ticket. An order can be attached for context.
export async function createSupportTicket(
	customerId: string,
	input: {
		category: SupportTicketCategory;
		subject: string;
		message: string;
		orderId?: string;
	},
): Promise<{ ok: true; ticket: unknown } | CustomerFailure> {
	if (input.orderId) {
		const order = await customerSupportRepository.findOrderForCustomer(
			customerId,
			input.orderId,
		);

		if (!order) {
			return { ok: false, status: 404, message: "That order does not exist." };
		}
	}

	const ticket = await customerSupportRepository.createSupportTicket({
		id: randomUUID(),
		customerId,
		orderId: input.orderId,
		category: input.category,
		subject: input.subject,
		message: input.message,
	});

	return { ok: true, ticket };
}

// Lists the customer's support tickets.
export async function listSupportTickets(
	customerId: string,
	status: "OPEN" | "IN_PROGRESS" | "RESOLVED" | undefined,
	page: number,
	limit: number,
) {
	const { tickets, total } = await customerSupportRepository.listSupportTickets(
		customerId,
		status,
		page,
		limit,
	);

	return {
		ok: true as const,
		tickets,
		total,
		page,
		limit,
		totalPages: Math.ceil(total / limit),
	};
}

// Loads one of the customer's tickets.
export async function getSupportTicket(
	customerId: string,
	ticketId: string,
): Promise<{ ok: true; ticket: unknown } | CustomerFailure> {
	const ticket = await customerSupportRepository.findSupportTicket(customerId, ticketId);

	if (!ticket) {
		return { ok: false, status: 404, message: "That support ticket does not exist." };
	}

	return { ok: true, ticket };
}
