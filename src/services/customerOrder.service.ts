import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { NotificationType, OrderStatus, Payment } from "../generated/prisma/client.ts";
import { customerCartRepository } from "../repositories/customerCart.repository.ts";
import {
	customerOrderRepository,
	type OrderWithRelations,
} from "../repositories/customerOrder.repository.ts";
import { customerProfileRepository } from "../repositories/customerProfile.repository.ts";
import { customerSupportRepository } from "../repositories/customerSupport.repository.ts";
import {
	expirePayment,
	findTransactionByExternalId,
	getPaymentMode,
	getPaymentStatus,
	initiatePayment,
	mapFapshiState,
	paymentLinkFor,
	type FapshiStatus,
} from "./fapshi.service.ts";
import type { CustomerFailure } from "./customer.types.ts";

type CheckoutSuccess = {
	ok: true;
	order: OrderWithRelations;
	payment: Payment;
	paymentLink: string | null;
	paymentMode: "MOCK" | "FAPSHI";
	reused: boolean;
};

// The parts of an order needed to put its items back into the cart.
type RestorableOrder = {
	restaurantId: string;
	items: Array<{
		menuItemId: string | null;
		quantity: number;
		unitPriceFcfa: number;
		optionsSnapshot: string | null;
	}>;
};

// A recovered transaction only needs these order fields. The receipt lookup
// returns a lighter order shape than the checkout query, so this keeps both usable.
type RecoverableOrder = RestorableOrder & {
	id: string;
	reference: string;
	customerId: string;
};

// A readable reference that is also safe to show to customers.
function generateOrderReference(): string {
	const date = new Date().toISOString().slice(0, 10).replace(/-/g, "");
	const random = randomBytes(3).toString("hex").toUpperCase();

	return `RST-${date}-${random}`;
}

// Fapshi has no idempotency keys. We derive one stable externalId from the
// customer and the Idempotency-Key, store it before calling Fapshi, and reuse it
// on every retry. The result is safe for Fapshi's [a-zA-Z0-9-_]{1,100} rule.
function buildPaymentExternalId(customerId: string, idempotencyKey: string): string {
	const digest = createHash("sha256")
		.update(`${customerId}:${idempotencyKey}`)
		.digest("hex");

	return `RST-${digest.slice(0, 40)}`;
}

// Reads a non-negative whole number from the platform settings.
function settingNumber(settings: Map<string, string>, key: string, fallback: number): number {
	const value = settings.get(key);

	if (!value) {
		return fallback;
	}

	const parsed = Number(value);

	return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback;
}

// Narrows a value from a Fapshi response or webhook body.
function isFapshiStatus(value: unknown): value is FapshiStatus {
	return (
		value === "CREATED" ||
		value === "PENDING" ||
		value === "SUCCESSFUL" ||
		value === "FAILED" ||
		value === "EXPIRED"
	);
}

// Saves an in-app notification. A notification failure must not break an order.
async function notify(input: {
	userId: string;
	type: NotificationType;
	title: string;
	body: string;
	orderId?: string;
}) {
	try {
		await customerSupportRepository.createNotification({
			id: randomUUID(),
			...input,
		});
	} catch (error) {
		console.error("Customer notification failed:", error);
	}
}

// Puts the items from a cancelled or failed checkout back into the cart.
// It only restores into an empty cart, so items added later are not overwritten.
async function restoreCartFromOrder(customerId: string, order: RestorableOrder) {
	try {
		const cart = await customerCartRepository.findOrCreateCart(customerId);

		await customerCartRepository.restoreFromOrder({
			cartId: cart.id,
			restaurantId: order.restaurantId,
			items: order.items,
		});
	} catch (error) {
		console.error("Cart restore failed:", error);
	}
}

// Starts the payment after the order and payment rows exist. The payment row
// already holds the externalId, so a crash here can be recovered on retry.
async function startPayment(input: {
	payment: Payment;
	order: OrderWithRelations;
	customerId: string;
	email: string | null;
	externalId: string;
}): Promise<
	| {
			ok: true;
			order: OrderWithRelations;
			payment: Payment;
			paymentLink: string | null;
			paymentMode: "MOCK" | "FAPSHI";
	  }
	| { ok: false; failure: CustomerFailure }
> {
	const outcome = await initiatePayment({
		amountFcfa: input.payment.amountFcfa,
		externalId: input.externalId,
		customerId: input.customerId,
		email: input.email,
		message: `Resto order ${input.order.reference}`,
	});

	if (!outcome.ok) {
		// Free the lock. A retry will reconcile with Fapshi before trying again.
		await customerOrderRepository.releasePaymentInitiation(input.payment.id);

		if (outcome.uncertain) {
			return {
				ok: false,
				failure: {
					ok: false,
					status: 502,
					message:
						"We could not confirm the payment start. Retry with the same Idempotency-Key so we can check Fapshi before creating another transaction.",
				},
			};
		}

		// Fapshi definitely refused, so no payment link exists. Cancel the order
		// and give the customer their cart back.
		const failed = await customerOrderRepository.failPayment(
			input.payment.id,
			"FAILED",
			outcome.message,
		);

		if (failed.kind === "already_succeeded") {
			const freshOrder = await customerOrderRepository.findOrder(
				input.customerId,
				input.order.id,
			);

			if (freshOrder?.payment) {
				return {
					ok: true,
					order: freshOrder,
					payment: freshOrder.payment,
					paymentLink: freshOrder.payment.paymentLink,
					paymentMode: "FAPSHI",
				};
			}
		}

		if (failed.kind === "failed") {
			await restoreCartFromOrder(input.customerId, input.order);
		}

		return {
			ok: false,
			failure: {
				ok: false,
				status: 502,
				message: "We could not start the online payment. Your cart was restored; please try again.",
			},
		};
	}

	const result = outcome.result;

	// Store the Fapshi transaction id immediately so a lost response is recoverable.
	await customerOrderRepository.savePaymentInitiation(input.payment.id, {
		providerRef: result.providerRef,
		paymentLink: result.paymentLink,
		expiresAt: result.expiresAt,
	});

	// Mock mode is already paid. Move the order from PENDING_PAYMENT to PLACED.
	if (result.state === "SUCCEEDED") {
		const confirmed = await customerOrderRepository.confirmPayment(input.payment.id);

		if (confirmed.kind === "not_found") {
			return {
				ok: false,
				failure: { ok: false, status: 404, message: "That payment does not exist." },
			};
		}

		if (confirmed.kind === "conflict") {
			return {
				ok: false,
				failure: {
					ok: false,
					status: 409,
					message: "The order changed while the payment was being confirmed. Please refresh.",
				},
			};
		}

		if (confirmed.kind === "succeeded" || confirmed.kind === "already_succeeded") {
			const freshOrder = await customerOrderRepository.findOrder(
				input.customerId,
				input.order.id,
			);

			if (!freshOrder?.payment) {
				return {
					ok: false,
					failure: { ok: false, status: 404, message: "That order does not exist." },
				};
			}

			await notify({
				userId: input.customerId,
				type: "ORDER",
				title: "Order placed",
				body: `Your order ${input.order.reference} has been placed.`,
				orderId: input.order.id,
			});

			return {
				ok: true,
				order: freshOrder,
				payment: freshOrder.payment,
				paymentLink: null,
				paymentMode: "MOCK",
			};
		}

		return {
			ok: false,
			failure: {
				ok: false,
				status: 409,
				message: "This payment can no longer be confirmed.",
			},
		};
	}

	await notify({
		userId: input.customerId,
		type: "PAYMENT",
		title: "Payment needed",
		body: `Your order ${input.order.reference} is waiting for payment.`,
		orderId: input.order.id,
	});

	const freshOrder = await customerOrderRepository.findOrder(input.customerId, input.order.id);

	if (!freshOrder?.payment) {
		return {
			ok: false,
			failure: { ok: false, status: 404, message: "That order does not exist." },
		};
	}

	return {
		ok: true,
		order: freshOrder,
		payment: freshOrder.payment,
		paymentLink: result.paymentLink,
		paymentMode: "FAPSHI",
	};
}

// Applies a transaction that Fapshi returned after our first response was lost.
async function applyRecoveredTransaction(
	payment: Payment,
	order: RecoverableOrder,
	transaction: Record<string, unknown>,
	customerId: string,
): Promise<CheckoutSuccess | CustomerFailure> {
	const transId = typeof transaction.transId === "string" ? transaction.transId : "";
	const status = transaction.status;

	if (!transId || !isFapshiStatus(status)) {
		return {
			ok: false,
			status: 502,
			message: "Fapshi returned an incomplete transaction.",
		};
	}

	const paymentLink = paymentLinkFor(transId);

	// Save the recovered transaction id before changing the order state.
	await customerOrderRepository.savePaymentInitiation(payment.id, {
		providerRef: transId,
		paymentLink,
		expiresAt: payment.expiresAt ?? new Date(Date.now() + 24 * 60 * 60 * 1000),
	});

	if (status === "SUCCESSFUL") {
		const confirmed = await customerOrderRepository.confirmPayment(payment.id);

		if (confirmed.kind === "not_found") {
			return { ok: false, status: 404, message: "That payment does not exist." };
		}

		if (confirmed.kind === "conflict") {
			return {
				ok: false,
				status: 409,
				message: "The order changed while the payment was being confirmed. Please refresh.",
			};
		}

		if (confirmed.kind === "succeeded" || confirmed.kind === "already_succeeded") {
			const freshOrder = await customerOrderRepository.findOrder(customerId, order.id);

			if (!freshOrder?.payment) {
				return { ok: false, status: 404, message: "That order does not exist." };
			}

			await notify({
				userId: customerId,
				type: "PAYMENT",
				title: "Payment confirmed",
				body: `Your payment for order ${order.reference} was confirmed.`,
				orderId: order.id,
			});

			return {
				ok: true,
				order: freshOrder,
				payment: freshOrder.payment,
				paymentLink: null,
				paymentMode: "FAPSHI",
				reused: true,
			};
		}

		return {
			ok: false,
			status: 409,
			message: "This payment can no longer be confirmed.",
		};
	}

	if (status === "FAILED" || status === "EXPIRED") {
		// Close a failed link so it cannot be paid after we cancel the order.
		if (status === "FAILED") {
			await expirePayment(transId);
		}

		const failed = await customerOrderRepository.failPayment(
			payment.id,
			status === "EXPIRED" ? "EXPIRED" : "FAILED",
			status === "EXPIRED" ? "The payment link expired." : "The payment failed.",
		);

		if (failed.kind === "failed") {
			await restoreCartFromOrder(customerId, order);
		}

		return {
			ok: false,
			status: 409,
			code: "CHECKOUT_FAILED",
			message: "The payment attempt failed. Your cart was restored; please try again.",
		};
	}

	// CREATED or PENDING: the transaction is alive and can be reused as-is.
	const freshOrder = await customerOrderRepository.findOrder(customerId, order.id);

	if (!freshOrder?.payment) {
		return { ok: false, status: 404, message: "That order does not exist." };
	}

	return {
		ok: true,
		order: freshOrder,
		payment: freshOrder.payment,
		paymentLink,
		paymentMode: "FAPSHI",
		reused: true,
	};
}

// Returns the payment that already belongs to this checkout. A retry with the
// same Idempotency-Key always lands here, so it never creates a second Fapshi link.
async function resumePayment(
	payment: Payment,
	order: OrderWithRelations,
	customerId: string,
): Promise<CheckoutSuccess | CustomerFailure> {
	const paymentMode = payment.provider === "MOCK" ? "MOCK" : "FAPSHI";

	if (payment.state === "SUCCEEDED") {
		return {
			ok: true,
			order,
			payment: order.payment ?? payment,
			paymentLink: payment.paymentLink,
			paymentMode,
			reused: true,
		};
	}

	if (payment.state === "FAILED" || payment.state === "EXPIRED" || payment.state === "REFUNDED") {
		return {
			ok: false,
			status: 409,
			code: "CHECKOUT_FAILED",
			message: "This checkout attempt already failed. Please start a new checkout.",
		};
	}

	if (payment.state !== "PENDING") {
		return {
			ok: false,
			status: 409,
			message: "This payment cannot be resumed.",
		};
	}

	// The Fapshi transaction id is already stored, so reuse that exact link.
	if (payment.providerRef) {
		return {
			ok: true,
			order,
			payment: order.payment ?? payment,
			paymentLink: payment.paymentLink ?? paymentLinkFor(payment.providerRef),
			paymentMode,
			reused: true,
		};
	}

	if (!payment.externalId) {
		return {
			ok: false,
			status: 409,
			message:
				"This order is waiting for payment but has no Fapshi transaction. Cancel it and start a new checkout.",
		};
	}

	// We never received a transaction id. Ask Fapshi whether the transaction was
	// created before starting another one. This is the lost-response recovery path.
	if (paymentMode === "FAPSHI") {
		const lookup = await findTransactionByExternalId(customerId, payment.externalId);

		if (!lookup.ok) {
			return {
				ok: false,
				status: 502,
				message: "We could not check the payment with Fapshi. Please try again.",
			};
		}

		if (lookup.transaction) {
			return applyRecoveredTransaction(payment, order, lookup.transaction, customerId);
		}
	}

	// Fapshi has no transaction for this externalId, so it is safe to start one.
	const claimed = await customerOrderRepository.claimPaymentInitiation(
		payment.id,
		new Date(Date.now() - 30_000),
	);

	if (!claimed) {
		return {
			ok: false,
			status: 409,
			message: "Your payment is already being started. Please wait a moment and try again.",
		};
	}

	const customer = await customerProfileRepository.findUser(customerId);
	const started = await startPayment({
		payment,
		order,
		customerId,
		email: customer?.email ?? null,
		externalId: payment.externalId,
	});

	if (!started.ok) {
		return started.failure;
	}

	return { ...started, reused: true };
}

// Creates the order, starts the online payment and returns the payment link.
export async function checkout(
	customerId: string,
	idempotencyKey: string,
	input: {
		fulfilmentMethod: "DELIVERY" | "PICKUP";
		addressId?: string;
		customerNote?: string;
		paymentMethod: "ONLINE";
	},
): Promise<CheckoutSuccess | CustomerFailure> {
	const externalId = buildPaymentExternalId(customerId, idempotencyKey);

	// Same Idempotency-Key means same checkout. Return the existing order and
	// payment instead of creating another Fapshi transaction.
	const existingPayment = await customerOrderRepository.findPaymentByExternalId(externalId);

	if (existingPayment) {
		return resumePayment(existingPayment, existingPayment.order, customerId);
	}

	// A different key must not create a second order while one is unpaid. The
	// same-key retry was already handled above, so reaching here means this is a
	// new checkout. The customer has to pay or cancel the existing order first.
	const pendingOrder = await customerOrderRepository.findPendingOrder(customerId);

	if (pendingOrder?.payment) {
		return {
			ok: false,
			status: 409,
			code: "CHECKOUT_IN_PROGRESS",
			message:
				"You already have an order waiting for payment. Pay it or cancel it before starting a new checkout.",
			details: { orderId: pendingOrder.id, paymentId: pendingOrder.payment.id },
		};
	}

	const cart = await customerCartRepository.findCart(customerId);

	if (!cart || cart.items.length === 0) {
		return { ok: false, status: 400, message: "Your cart is empty." };
	}

	if (!cart.restaurant) {
		return { ok: false, status: 400, message: "Your cart has no restaurant." };
	}

	if (cart.restaurant.status !== "APPROVED" || !cart.restaurant.isOpen) {
		return {
			ok: false,
			status: 409,
			message: "That restaurant is not accepting orders right now.",
		};
	}

	if (input.fulfilmentMethod === "DELIVERY" && !cart.restaurant.offersDelivery) {
		return {
			ok: false,
			status: 400,
			message: "This restaurant does not offer delivery.",
		};
	}

	if (input.fulfilmentMethod === "PICKUP" && !cart.restaurant.offersPickup) {
		return {
			ok: false,
			status: 400,
			message: "This restaurant does not offer pickup.",
		};
	}

	// Delivery needs one of the customer's saved addresses with a landmark note.
	let addressSnapshot: string | null = null;

	if (input.fulfilmentMethod === "DELIVERY") {
		if (!input.addressId) {
			return {
				ok: false,
				status: 400,
				message: "Choose a saved delivery address.",
			};
		}

		const address = await customerProfileRepository.findAddress(customerId, input.addressId);

		if (!address) {
			return {
				ok: false,
				status: 400,
				message: "That saved delivery address does not exist.",
			};
		}

		if (!address.landmarkNote.trim()) {
			return {
				ok: false,
				status: 400,
				message: "The delivery address needs a landmark note.",
			};
		}

		addressSnapshot = JSON.stringify({
			id: address.id,
			label: address.label,
			recipientName: address.recipientName,
			phone: address.phone,
			street: address.street,
			city: address.city,
			landmarkNote: address.landmarkNote,
		});
	}

	// Revalidate availability and price before any money is requested.
	const unavailableItems: string[] = [];
	const changedPrices: { name: string; oldPriceFcfa: number; newPriceFcfa: number }[] = [];

	for (const item of cart.items) {
		const isVisible =
			item.menuItem.isAvailable &&
			item.menuItem.moderationStatus === "VISIBLE" &&
			item.menuItem.restaurant.status === "APPROVED" &&
			item.menuItem.restaurant.isOpen &&
			item.menuItem.restaurantId === cart.restaurant.id;

		if (!isVisible) {
			unavailableItems.push(item.menuItem.name);
			continue;
		}

		const currentUnitPrice =
			item.menuItem.priceFcfa +
			item.selectedOptions.reduce(
				(sum, selected) => sum + selected.option.priceDeltaFcfa,
				0,
			);

		if (currentUnitPrice !== item.unitPriceFcfa) {
			changedPrices.push({
				name: item.menuItem.name,
				oldPriceFcfa: item.unitPriceFcfa,
				newPriceFcfa: currentUnitPrice,
			});

			// Store the new price so a retry after reviewing the cart succeeds.
			await customerCartRepository.updateCartItem(item.id, {
				unitPriceFcfa: currentUnitPrice,
			});
		}
	}

	if (unavailableItems.length > 0) {
		return {
			ok: false,
			status: 409,
			code: "ITEM_UNAVAILABLE",
			message: `Some items are no longer available: ${unavailableItems.join(", ")}.`,
			details: { items: unavailableItems },
		};
	}

	if (changedPrices.length > 0) {
		return {
			ok: false,
			status: 409,
			code: "PRICE_CHANGED",
			message: "Some prices changed. Review your cart and try again.",
			details: { items: changedPrices },
		};
	}

	const subtotalFcfa = cart.items.reduce(
		(sum, item) => sum + item.unitPriceFcfa * item.quantity,
		0,
	);

	const settings = await customerSupportRepository.getSettings([
		"delivery_fee_fcfa",
		"min_order_fcfa",
	]);
	const settingMap = new Map(settings.map((setting) => [setting.key, setting.value]));
	const platformDeliveryFee = settingNumber(settingMap, "delivery_fee_fcfa", 1000);
	const platformMinOrder = settingNumber(settingMap, "min_order_fcfa", 0);
	const minimumOrder = Math.max(cart.restaurant.minOrderFcfa, platformMinOrder);

	if (subtotalFcfa < minimumOrder) {
		return {
			ok: false,
			status: 400,
			message: `The minimum order for this restaurant is ${minimumOrder} FCFA.`,
		};
	}

	const deliveryFeeFcfa =
		input.fulfilmentMethod === "DELIVERY"
			? (cart.restaurant.deliveryFeeFcfa ?? platformDeliveryFee)
			: 0;
	const serviceFeeFcfa = 0;
	const taxFcfa = 0;
	const discountFcfa = 0;
	const totalFcfa =
		subtotalFcfa + deliveryFeeFcfa + serviceFeeFcfa + taxFcfa - discountFcfa;

	const orderId = randomUUID();
	const reference = generateOrderReference();
	const paymentId = randomUUID();
	const customer = await customerProfileRepository.findUser(customerId);
	const paymentMode = getPaymentMode() === "mock" ? "MOCK" : "FAPSHI";

	// Save the order and payment before calling Fapshi. The externalId is stored
	// first, so a lost Fapshi response can be reconciled without a second charge.
	const created = await customerOrderRepository.createOrderWithPayment({
		order: {
			id: orderId,
			reference,
			customerId,
			restaurantId: cart.restaurant.id,
			status: "PENDING_PAYMENT",
			fulfilmentMethod: input.fulfilmentMethod,
			subtotalFcfa,
			deliveryFeeFcfa,
			serviceFeeFcfa,
			taxFcfa,
			discountFcfa,
			totalFcfa,
			paymentMethod: "ONLINE",
			customerNote: input.customerNote ?? null,
			addressSnapshot,
		},
		items: cart.items.map((item) => ({
			id: randomUUID(),
			menuItemId: item.menuItemId,
			name: item.menuItem.name,
			unitPriceFcfa: item.unitPriceFcfa,
			quantity: item.quantity,
			optionsSnapshot: item.optionsSnapshot,
			lineTotalFcfa: item.unitPriceFcfa * item.quantity,
		})),
		payment: {
			id: paymentId,
			state: "PENDING",
			amountFcfa: totalFcfa,
			provider: paymentMode,
			providerRef: null,
			paymentLink: null,
			externalId,
			initiationStartedAt: new Date(),
			expiresAt: null,
		},
		cartId: cart.id,
		cartVersion: cart.version,
	});

	if (created.kind === "cart_changed") {
		return {
			ok: false,
			status: 409,
			code: "CART_CHANGED",
			message: "Your cart changed while checking out. Please review it and try again.",
		};
	}

	const order = created.order;

	if (!order.payment) {
		return {
			ok: false,
			status: 500,
			message: "The payment record could not be created.",
		};
	}

	const started = await startPayment({
		payment: order.payment,
		order,
		customerId,
		email: customer?.email ?? null,
		externalId,
	});

	if (!started.ok) {
		return started.failure;
	}

	return { ...started, reused: false };
}

// Lists the customer's orders, newest first.
export async function listOrders(
	customerId: string,
	status: OrderStatus | undefined,
	page: number,
	limit: number,
) {
	const { orders, total } = await customerOrderRepository.listOrders(
		customerId,
		status,
		page,
		limit,
	);

	return {
		ok: true as const,
		orders,
		total,
		page,
		limit,
		totalPages: Math.ceil(total / limit),
	};
}

// Loads one order with its timeline.
export async function getOrder(
	customerId: string,
	orderId: string,
): Promise<{ ok: true; order: unknown } | CustomerFailure> {
	const order = await customerOrderRepository.findOrder(customerId, orderId);

	if (!order) {
		return { ok: false, status: 404, message: "That order does not exist." };
	}

	return { ok: true, order };
}

// Cancels an order while the cancellation window is open.
export async function cancelOrder(
	customerId: string,
	orderId: string,
	reason?: string,
): Promise<
	| { ok: true; order: unknown; message: string; refundPending: boolean }
	| CustomerFailure
> {
	const result = await customerOrderRepository.cancelOrder(customerId, orderId, reason);

	if (result.kind === "not_found") {
		return { ok: false, status: 404, message: "That order does not exist." };
	}

	if (result.kind === "not_allowed") {
		return {
			ok: false,
			status: 409,
			message:
				"The restaurant has already accepted this order. Please contact support to request a cancellation.",
		};
	}

	if (result.kind === "conflict") {
		return {
			ok: false,
			status: 409,
			message: "The order changed while you were cancelling it. Please refresh and try again.",
		};
	}

	if (result.kind === "already_cancelled") {
		return {
			ok: true,
			order: result.order,
			message: "This order is already cancelled.",
			refundPending: false,
		};
	}

	// Close an unused Fapshi link. The order is already cancelled even if this fails.
	if (
		result.payment?.provider === "FAPSHI" &&
		result.payment.providerRef &&
		result.payment.state === "PENDING"
	) {
		void expirePayment(result.payment.providerRef);
	}

	// An unpaid order never reached the restaurant, so give the cart back.
	if (result.previousStatus === "PENDING_PAYMENT") {
		await restoreCartFromOrder(customerId, result.order);
	}

	const refundPending = result.payment?.state === "SUCCEEDED";

	await notify({
		userId: customerId,
		type: "CANCELLATION",
		title: "Order cancelled",
		body: refundPending
			? "Your order was cancelled. A successful payment will be reviewed for a refund."
			: "Your order was cancelled.",
		orderId,
	});

	return {
		ok: true,
		order: result.order,
		message: refundPending
			? "Your order was cancelled. The payment will be reviewed for a refund."
			: "Your order was cancelled.",
		refundPending,
	};
}

// Lists the customer's payment history.
export async function listPayments(
	customerId: string,
	state: "PENDING" | "SUCCEEDED" | "FAILED" | "EXPIRED" | "UNKNOWN" | "REFUNDED" | undefined,
	page: number,
	limit: number,
) {
	const { payments, total } = await customerOrderRepository.listPayments(
		customerId,
		state,
		page,
		limit,
	);

	return {
		ok: true as const,
		payments,
		total,
		page,
		limit,
		totalPages: Math.ceil(total / limit),
	};
}

// Builds the receipt for one payment.
export async function getReceipt(
	customerId: string,
	paymentId: string,
): Promise<{ ok: true; receipt: unknown } | CustomerFailure> {
	const payment = await customerOrderRepository.findPayment(customerId, paymentId);

	if (!payment) {
		return { ok: false, status: 404, message: "That payment does not exist." };
	}

	return {
		ok: true,
		receipt: {
			paymentId: payment.id,
			state: payment.state,
			amountFcfa: payment.amountFcfa,
			provider: payment.provider,
			providerRef: payment.providerRef,
			createdAt: payment.createdAt,
			updatedAt: payment.updatedAt,
			order: {
				id: payment.order.id,
				reference: payment.order.reference,
				status: payment.order.status,
				totalFcfa: payment.order.totalFcfa,
				placedAt: payment.order.placedAt,
				restaurant: payment.order.restaurant,
				items: payment.order.items,
			},
		},
	};
}

// Re-checks a pending payment with Fapshi. Useful when a webhook was missed.
export async function verifyPayment(
	customerId: string,
	paymentId: string,
): Promise<
	| { ok: true; payment: unknown; order: unknown; message: string }
	| CustomerFailure
> {
	const payment = await customerOrderRepository.findPayment(customerId, paymentId);

	if (!payment) {
		return { ok: false, status: 404, message: "That payment does not exist." };
	}

	// Mock payments are already final.
	if (payment.provider === "MOCK") {
		return {
			ok: true,
			payment,
			order: payment.order,
			message:
				payment.state === "SUCCEEDED"
					? "The payment is successful."
					: `The payment is ${payment.state.toLowerCase()}.`,
		};
	}

	if (
		payment.state === "SUCCEEDED" ||
		payment.state === "FAILED" ||
		payment.state === "EXPIRED" ||
		payment.state === "REFUNDED"
	) {
		return {
			ok: true,
			payment,
			order: payment.order,
			message: `The payment is ${payment.state.toLowerCase()}.`,
		};
	}

	// The initiate-pay response was lost. Find the transaction by our externalId.
	if (!payment.providerRef) {
		if (!payment.externalId) {
			return {
				ok: false,
				status: 409,
				message: "This payment has no Fapshi transaction to check.",
			};
		}

		const lookup = await findTransactionByExternalId(customerId, payment.externalId);

		if (!lookup.ok) {
			return {
				ok: false,
				status: 502,
				message: "We could not check the payment with Fapshi. Please try again.",
			};
		}

		if (!lookup.transaction) {
			return {
				ok: false,
				status: 409,
				message:
					"Fapshi has no transaction for this payment yet. Retry checkout with the same Idempotency-Key.",
			};
		}

		const recovered = await applyRecoveredTransaction(
			payment,
			payment.order,
			lookup.transaction,
			customerId,
		);

		if (!recovered.ok) {
			return recovered;
		}

		return {
			ok: true,
			payment: recovered.payment,
			order: recovered.order,
			message:
				recovered.payment.state === "SUCCEEDED"
					? "The payment is successful and the order is placed."
					: "The payment is still pending.",
		};
	}

	const status = await getPaymentStatus(payment.providerRef);

	if (!status.ok) {
		return {
			ok: false,
			status: 502,
			message: "We could not check the payment with Fapshi. Please try again.",
		};
	}

	if (status.status === "SUCCESSFUL") {
		const result = await customerOrderRepository.confirmPayment(payment.id);

		if (result.kind === "not_found") {
			return { ok: false, status: 404, message: "That payment does not exist." };
		}

		if (result.kind === "conflict") {
			return {
				ok: false,
				status: 409,
				message: "The order changed while the payment was being confirmed. Please refresh.",
			};
		}

		const freshOrder = await customerOrderRepository.findOrder(customerId, payment.order.id);

		if (!freshOrder) {
			return { ok: false, status: 404, message: "That order does not exist." };
		}

		await notify({
			userId: customerId,
			type: "PAYMENT",
			title: "Payment confirmed",
			body: "Your payment was confirmed and your order is now placed.",
			orderId: freshOrder.id,
		});

		return {
			ok: true,
			payment: freshOrder.payment ?? result.payment,
			order: freshOrder,
			message: "The payment is successful and the order is placed.",
		};
	}

	if (status.status === "FAILED" || status.status === "EXPIRED") {
		const state = mapFapshiState(status.status);

		// A failed link can still be retried on Fapshi. Close it before cancelling.
		if (state === "FAILED") {
			await expirePayment(payment.providerRef);
		}

		const result = await customerOrderRepository.failPayment(
			payment.id,
			state === "EXPIRED" ? "EXPIRED" : "FAILED",
			state === "EXPIRED" ? "The payment link expired." : "The payment failed.",
		);

		if (result.kind === "not_found") {
			return { ok: false, status: 404, message: "That payment does not exist." };
		}

		if (result.kind === "conflict") {
			return {
				ok: false,
				status: 409,
				message: "The order changed while the payment was being checked. Please refresh.",
			};
		}

		if (result.kind === "already_succeeded") {
			return {
				ok: true,
				payment: result.payment,
				order: payment.order,
				message: "The payment is successful.",
			};
		}

		if (result.kind === "failed") {
			await restoreCartFromOrder(customerId, payment.order);

			await notify({
				userId: customerId,
				type: "PAYMENT",
				title: "Payment failed",
				body: "The payment could not be completed. Please check your balance and try again.",
				orderId: payment.order.id,
			});
		}

		const freshOrder = await customerOrderRepository.findOrder(customerId, payment.order.id);

		return {
			ok: true,
			payment: freshOrder?.payment ?? result.payment,
			order: freshOrder ?? payment.order,
			message:
				state === "EXPIRED"
					? "The payment link expired."
					: "The payment failed. Please check your balance and try again.",
		};
	}

	return {
		ok: true,
		payment,
		order: payment.order,
		message: "The payment is still pending.",
	};
}

// Handles a Fapshi webhook. The controller has already checked x-wh-secret.
export async function handleFapshiWebhook(body: Record<string, unknown>) {
	const transId = typeof body.transId === "string" ? body.transId : "";
	const status = body.status;
	const externalId = typeof body.externalId === "string" ? body.externalId : "";

	if (!transId || !isFapshiStatus(status)) {
		return { ok: false as const, status: 400, message: "The webhook body is incomplete." };
	}

	let payment = await customerOrderRepository.findPaymentByProviderRef(transId);

	// The initiate-pay response may have been lost, so the transId is not saved
	// yet. The webhook carries our externalId, which lets us attach it safely.
	if (!payment && externalId) {
		const byExternalId = await customerOrderRepository.findPaymentByExternalId(externalId);

		if (byExternalId && !byExternalId.providerRef) {
			await customerOrderRepository.savePaymentInitiation(byExternalId.id, {
				providerRef: transId,
				paymentLink: paymentLinkFor(transId),
				expiresAt: byExternalId.expiresAt ?? new Date(Date.now() + 24 * 60 * 60 * 1000),
			});

			payment = byExternalId;
		}
	}

	if (!payment) {
		// Returning 200 stops Fapshi from treating an old test transaction as a failure.
		return { ok: true as const, ignored: true, message: "Unknown transaction ignored." };
	}

	if (status === "SUCCESSFUL") {
		const result = await customerOrderRepository.confirmPayment(payment.id);

		if (result.kind === "succeeded" || result.kind === "already_succeeded") {
			await notify({
				userId: payment.order.customerId,
				type: "PAYMENT",
				title: "Payment confirmed",
				body: `Your payment for order ${payment.order.reference} was confirmed.`,
				orderId: payment.order.id,
			});
		}

		return { ok: true as const, ignored: false, message: "Payment confirmed." };
	}

	if (status === "FAILED" || status === "EXPIRED") {
		// Close a failed link before cancelling the order so it cannot be paid later.
		if (status === "FAILED") {
			await expirePayment(transId);
		}

		const result = await customerOrderRepository.failPayment(
			payment.id,
			status === "EXPIRED" ? "EXPIRED" : "FAILED",
			status === "EXPIRED" ? "The payment link expired." : "The payment failed.",
		);

		if (result.kind === "failed") {
			await restoreCartFromOrder(payment.order.customerId, payment.order);

			await notify({
				userId: payment.order.customerId,
				type: "PAYMENT",
				title: "Payment failed",
				body: `The payment for order ${payment.order.reference} could not be completed.`,
				orderId: payment.order.id,
			});
		}

		return { ok: true as const, ignored: false, message: "Payment failure recorded." };
	}

	return { ok: true as const, ignored: true, message: "Payment is still pending." };
}
