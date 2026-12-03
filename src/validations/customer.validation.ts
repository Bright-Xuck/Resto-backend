import { z } from "zod";

// Shared page fields for customer lists.
export const paginationSchema = z.object({
	page: z.coerce.number().int().min(1).default(1),
	limit: z.coerce.number().int().min(1).max(100).default(20),
});

// Route parameter used by most customer endpoints.
export const idParamSchema = z.object({
	id: z.string().uuid("That id is not valid"),
});

// Cameroon mobile numbers: +237 followed by 6 and eight more digits.
const phone = z
	.string()
	.trim()
	.regex(/^\+2376\d{8}$/, "Phone must be a Cameroon number like +2376XXXXXXXX");

// Allows Cameroon names with French accents, spaces, apostrophes and hyphens.
const personName = z
	.string()
	.trim()
	.min(2, "Name is required")
	.max(80, "Name is too long")
	.regex(/^[A-Za-zÀ-ÿ' -]+$/, "Name contains invalid characters");

const locale = z.enum(["en", "fr"]);

// Body for editing the customer's own profile. Email and phone changes are not
// allowed here yet because they need a verification step.
export const profileUpdateSchema = z
	.object({
		fullName: personName.optional(),
		locale: locale.optional(),
	})
	.refine((data) => data.fullName !== undefined || data.locale !== undefined, {
		message: "Send at least one field to change",
	});

// Body for saving a delivery address. The landmark note is mandatory because
// Buea addresses are landmark-relative (CT-4, FR-SYS-06).
export const addressCreateSchema = z.object({
	label: z.string().trim().min(1).max(40).optional(),
	recipientName: personName,
	phone,
	street: z.string().trim().min(3, "Street or area is required").max(200),
	city: z.string().trim().min(2, "City is required").max(80).default("Buea"),
	landmarkNote: z
		.string()
		.trim()
		.min(3, "Add a landmark note so the rider can find you")
		.max(300, "The landmark note is too long"),
	isDefault: z.boolean().default(false),
});

// Body for editing an address. Every field is optional but at least one is required.
export const addressUpdateSchema = z
	.object({
		label: z.string().trim().min(1).max(40).optional(),
		recipientName: personName.optional(),
		phone: phone.optional(),
		street: z.string().trim().min(3, "Street or area is required").max(200).optional(),
		city: z.string().trim().min(2, "City is required").max(80).optional(),
		landmarkNote: z
			.string()
			.trim()
			.min(3, "Add a landmark note so the rider can find you")
			.max(300, "The landmark note is too long")
			.optional(),
		isDefault: z.boolean().optional(),
	})
	.refine((data) => Object.values(data).some((value) => value !== undefined), {
		message: "Send at least one field to change",
	});

// Query for restaurant discovery.
export const restaurantListQuerySchema = paginationSchema.extend({
	q: z.string().trim().min(1).max(100).optional(),
	category: z.string().trim().min(1).max(80).optional(),
	availability: z.enum(["open", "closed"]).optional(),
});

// Query for menu search inside one restaurant.
export const menuQuerySchema = z.object({
	q: z.string().trim().min(1).max(100).optional(),
	category: z.string().trim().min(1).max(80).optional(),
});

// Body for adding an item to the cart.
export const cartAddSchema = z.object({
	menuItemId: z.string().uuid("That menu item id is not valid"),
	quantity: z.coerce.number().int().min(1, "Quantity must be at least 1").max(99).default(1),
	optionIds: z.array(z.string().uuid("That option id is not valid")).max(20).default([]),
	// Set this only after the customer confirms the restaurant switch.
	confirmSwitch: z.boolean().default(false),
});

// Body for changing a cart line.
export const cartUpdateSchema = z
	.object({
		quantity: z.coerce.number().int().min(1, "Quantity must be at least 1").max(99).optional(),
		optionIds: z.array(z.string().uuid("That option id is not valid")).max(20).optional(),
	})
	.refine((data) => data.quantity !== undefined || data.optionIds !== undefined, {
		message: "Send a quantity or new options",
	});

// Body for the confirmed restaurant switch. The endpoint itself is the confirmation.
export const cartSwitchSchema = z.object({
	menuItemId: z.string().uuid("That menu item id is not valid"),
	quantity: z.coerce.number().int().min(1, "Quantity must be at least 1").max(99).default(1),
	optionIds: z.array(z.string().uuid("That option id is not valid")).max(20).default([]),
});

// Body for checkout. Payment is online-only for now.
export const checkoutSchema = z.object({
	fulfilmentMethod: z.enum(["DELIVERY", "PICKUP"]),
	addressId: z.string().uuid("That address id is not valid").optional(),
	customerNote: z.string().trim().max(500, "The note is too long").optional(),
	paymentMethod: z.enum(["ONLINE"]).default("ONLINE"),
});

// Query for the customer's order history.
export const orderListQuerySchema = paginationSchema.extend({
	status: z
		.enum([
			"PENDING_PAYMENT",
			"PLACED",
			"ACCEPTED",
			"PREPARING",
			"READY_FOR_PICKUP",
			"OUT_FOR_DELIVERY",
			"COMPLETED",
			"DELIVERY_FAILED",
			"CANCELLED",
			"REJECTED",
		])
		.optional(),
});

// Body for cancelling an order. The reason is optional but useful to support.
export const orderCancelSchema = z.object({
	reason: z.string().trim().min(3, "Give a short reason").max(300).optional(),
});

// Body for reviewing a completed order.
export const reviewCreateSchema = z.object({
	rating: z.coerce
		.number()
		.int("Rating must be a whole number")
		.min(1, "Rating must be between 1 and 5")
		.max(5, "Rating must be between 1 and 5"),
	comment: z.string().trim().max(1000, "The review is too long").optional(),
});

// Query for the customer's payment history.
export const paymentListQuerySchema = paginationSchema.extend({
	state: z.enum(["PENDING", "SUCCEEDED", "FAILED", "EXPIRED", "UNKNOWN", "REFUNDED"]).optional(),
});

// Body for saving a favourite. Exactly one target is required.
export const favouriteCreateSchema = z
	.object({
		restaurantId: z.string().uuid("That restaurant id is not valid").optional(),
		menuItemId: z.string().uuid("That menu item id is not valid").optional(),
	})
	.refine(
		(data) => (data.restaurantId ? 1 : 0) + (data.menuItemId ? 1 : 0) === 1,
		{ message: "Choose either a restaurant or a menu item, not both" },
	);

// Query for the notification list.
export const notificationListQuerySchema = paginationSchema.extend({
	unread: z.enum(["true", "false"]).optional(),
});

// Body for contacting support.
export const supportCreateSchema = z.object({
	category: z.enum(["ACCOUNT", "ORDER", "PAYMENT", "DELIVERY", "OTHER"]),
	subject: z.string().trim().min(3, "Add a short subject").max(120, "The subject is too long"),
	message: z
		.string()
		.trim()
		.min(10, "Describe the problem in a little more detail")
		.max(2000, "The message is too long"),
	orderId: z.string().uuid("That order id is not valid").optional(),
});

// Query for the customer's support tickets.
export const supportListQuerySchema = paginationSchema.extend({
	status: z.enum(["OPEN", "IN_PROGRESS", "RESOLVED"]).optional(),
});

// Policy slug in the route.
export const policyParamSchema = z.object({
	slug: z
		.string()
		.trim()
		.min(1)
		.max(60)
		.regex(/^[a-z0-9-]+$/, "That policy does not exist"),
});
