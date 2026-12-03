import { randomUUID } from "node:crypto";
import { prisma } from "../config/prisma.ts";
import type {
	FulfilmentMethod,
	OrderStatus,
	PaymentMethod,
	PaymentState,
} from "../generated/prisma/client.ts";
import { Prisma } from "../generated/prisma/client.ts";

// Shape returned by order history and detail screens.
export const orderInclude = {
	restaurant: {
		select: {
			id: true,
			name: true,
			category: true,
			imageUrl: true,
			address: true,
			phone: true,
			offersDelivery: true,
			offersPickup: true,
		},
	},
	items: { orderBy: { createdAt: "asc" } },
	payment: true,
	review: { select: { id: true, rating: true, comment: true, createdAt: true } },
} satisfies Prisma.OrderInclude;

export type OrderWithRelations = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

type NewOrder = {
	id: string;
	reference: string;
	customerId: string;
	restaurantId: string;
	status: OrderStatus;
	fulfilmentMethod: FulfilmentMethod;
	subtotalFcfa: number;
	deliveryFeeFcfa: number;
	serviceFeeFcfa: number;
	taxFcfa: number;
	discountFcfa: number;
	totalFcfa: number;
	paymentMethod: PaymentMethod;
	customerNote?: string | null;
	addressSnapshot?: string | null;
};

type NewOrderItem = {
	id: string;
	menuItemId: string;
	name: string;
	unitPriceFcfa: number;
	quantity: number;
	optionsSnapshot?: string | null;
	lineTotalFcfa: number;
};

type NewPayment = {
	id: string;
	state: PaymentState;
	amountFcfa: number;
	provider?: string | null;
	providerRef?: string | null;
	paymentLink?: string | null;
	externalId: string;
	initiationStartedAt?: Date | null;
	expiresAt?: Date | null;
};

// Reads and writes customer orders, payments and order history.
export const customerOrderRepository = {
	// Creates the order, its item snapshots, the payment row and clears the cart.
	// The cart version is claimed first so two concurrent checkouts cannot both
	// create an order from the same cart.
	createOrderWithPayment(input: {
		order: NewOrder;
		items: NewOrderItem[];
		payment: NewPayment;
		cartId: string;
		cartVersion: number;
	}) {
		return prisma.$transaction(async (tx) => {
			const claimed = await tx.cart.updateMany({
				where: { id: input.cartId, version: input.cartVersion },
				data: { restaurantId: null, version: { increment: 1 } },
			});

			if (claimed.count === 0) {
				return { kind: "cart_changed" as const };
			}

			const order = await tx.order.create({ data: input.order });

			await tx.orderItem.createMany({
				data: input.items.map((item) => ({ ...item, orderId: order.id })),
			});

			// The first event records the order exactly as it was created.
			await tx.orderEvent.create({
				data: {
					id: randomUUID(),
					orderId: order.id,
					version: 1,
					status: input.order.status,
					note: "Order created, waiting for payment",
					createdById: input.order.customerId,
				},
			});

			await tx.payment.create({
				data: {
					id: input.payment.id,
					orderId: order.id,
					state: input.payment.state,
					amountFcfa: input.payment.amountFcfa,
					provider: input.payment.provider ?? null,
					providerRef: input.payment.providerRef ?? null,
					paymentLink: input.payment.paymentLink ?? null,
					externalId: input.payment.externalId,
					initiationStartedAt: input.payment.initiationStartedAt ?? null,
					expiresAt: input.payment.expiresAt ?? null,
				},
			});

			// Checkout consumes the cart in the same transaction as the order.
			await tx.cartItem.deleteMany({ where: { cartId: input.cartId } });

			const created = await tx.order.findUniqueOrThrow({
				where: { id: order.id },
				include: orderInclude,
			});

			return { kind: "created" as const, order: created };
		});
	},

	async listOrders(
		customerId: string,
		status: OrderStatus | undefined,
		page: number,
		limit: number,
	) {
		const where = {
			customerId,
			...(status ? { status } : {}),
		};

		const [orders, total] = await prisma.$transaction([
			prisma.order.findMany({
				where,
				orderBy: { placedAt: "desc" },
				skip: (page - 1) * limit,
				take: limit,
				include: orderInclude,
			}),
			prisma.order.count({ where }),
		]);

		return { orders, total };
	},

	// Loads one order with its timeline and payment.
	findOrder(customerId: string, orderId: string) {
		return prisma.order.findFirst({
			where: { id: orderId, customerId },
			include: {
				...orderInclude,
				events: { orderBy: { version: "asc" } },
				refunds: true,
			},
		});
	},

	// A customer can only have one order waiting for payment at a time. This
	// stops a double-click with a new Idempotency-Key from creating a second order.
	findPendingOrder(customerId: string) {
		return prisma.order.findFirst({
			where: { customerId, status: "PENDING_PAYMENT" },
			orderBy: { placedAt: "desc" },
			include: orderInclude,
		});
	},

	// A retry with the same Idempotency-Key maps to this stable externalId.
	findPaymentByExternalId(externalId: string) {
		return prisma.payment.findUnique({
			where: { externalId },
			include: { order: { include: orderInclude } },
		});
	},

	// Takes a short lock before calling Fapshi. A stale lock can be reclaimed
	// after a crash, but two live retries cannot both start a transaction.
	async claimPaymentInitiation(paymentId: string, staleBefore: Date) {
		const result = await prisma.payment.updateMany({
			where: {
				id: paymentId,
				OR: [
					{ initiationStartedAt: null },
					{ initiationStartedAt: { lt: staleBefore } },
				],
			},
			data: { initiationStartedAt: new Date() },
		});

		return result.count === 1;
	},

	// Saves the Fapshi transaction id and link as soon as they are known.
	savePaymentInitiation(
		paymentId: string,
		data: { providerRef: string; paymentLink: string | null; expiresAt: Date | null },
	) {
		return prisma.payment.update({
			where: { id: paymentId },
			data: {
				providerRef: data.providerRef,
				paymentLink: data.paymentLink,
				expiresAt: data.expiresAt,
				initiationStartedAt: null,
				failureReason: null,
			},
		});
	},

	// Frees the lock after an uncertain Fapshi response so a retry can reconcile.
	releasePaymentInitiation(paymentId: string) {
		return prisma.payment.update({
			where: { id: paymentId },
			data: { initiationStartedAt: null },
		});
	},

	// Cancels an order only in the states where the customer is still allowed to.
	async cancelOrder(customerId: string, orderId: string, reason?: string) {
		return prisma.$transaction(async (tx) => {
			const order = await tx.order.findFirst({
				where: { id: orderId, customerId },
				include: { payment: true },
			});

			if (!order) {
				return { kind: "not_found" as const };
			}

			if (order.status === "CANCELLED") {
				return { kind: "already_cancelled" as const, order };
			}

			// After the merchant accepts, the customer can only ask support.
			if (order.status !== "PENDING_PAYMENT" && order.status !== "PLACED") {
				return { kind: "not_allowed" as const, order };
			}

			const changed = await tx.order.updateMany({
				where: { id: order.id, version: order.version, status: order.status },
				data: {
					status: "CANCELLED",
					cancelledAt: new Date(),
					cancellationReason: reason ?? "Cancelled by customer",
					version: { increment: 1 },
				},
			});

			if (changed.count === 0) {
				return { kind: "conflict" as const };
			}

			await tx.orderEvent.create({
				data: {
					id: randomUUID(),
					orderId: order.id,
					version: order.version + 1,
					status: "CANCELLED",
					note: reason ?? "Cancelled by customer",
					createdById: customerId,
				},
			});

			// An unpaid link is closed. A successful payment stays for refund review.
			if (order.payment?.state === "PENDING") {
				await tx.payment.update({
					where: { id: order.payment.id },
					data: { state: "EXPIRED", failureReason: "Order cancelled" },
				});
			}

			const updated = await tx.order.findUniqueOrThrow({
				where: { id: order.id },
				include: orderInclude,
			});

			return {
				kind: "cancelled" as const,
				previousStatus: order.status,
				order: updated,
				payment: order.payment,
			};
		});
	},

	async listPayments(
		customerId: string,
		state: PaymentState | undefined,
		page: number,
		limit: number,
	) {
		const where = {
			order: { is: { customerId } },
			...(state ? { state } : {}),
		};

		const [payments, total] = await prisma.$transaction([
			prisma.payment.findMany({
				where,
				orderBy: { createdAt: "desc" },
				skip: (page - 1) * limit,
				take: limit,
				include: {
					order: {
						select: {
							id: true,
							reference: true,
							status: true,
							totalFcfa: true,
							placedAt: true,
							restaurant: { select: { id: true, name: true } },
						},
					},
				},
			}),
			prisma.payment.count({ where }),
		]);

		return { payments, total };
	},

	// Loads a payment and its order for the receipt screen.
	findPayment(customerId: string, paymentId: string) {
		return prisma.payment.findFirst({
			where: { id: paymentId, order: { is: { customerId } } },
			include: {
				order: {
					include: {
						restaurant: { select: { id: true, name: true, address: true, phone: true } },
						items: { orderBy: { createdAt: "asc" } },
					},
				},
			},
		});
	},

	// Webhook lookup by the Fapshi transaction id.
	findPaymentByProviderRef(providerRef: string) {
		return prisma.payment.findFirst({
			where: { providerRef },
			include: { order: { include: { items: true } } },
		});
	},

	// Marks a pending payment successful and moves the order to PLACED.
	async confirmPayment(paymentId: string) {
		return prisma.$transaction(async (tx) => {
			const payment = await tx.payment.findUnique({
				where: { id: paymentId },
				include: { order: true },
			});

			if (!payment) {
				return { kind: "not_found" as const };
			}

			if (payment.state === "SUCCEEDED") {
				return { kind: "already_succeeded" as const, payment };
			}

			if (payment.state !== "PENDING") {
				return { kind: "terminal" as const, payment };
			}

			await tx.payment.update({
				where: { id: paymentId },
				data: {
					state: "SUCCEEDED",
					failureReason: null,
					initiationStartedAt: null,
				},
			});

			let order = payment.order;

			if (order.status === "PENDING_PAYMENT") {
				const changed = await tx.order.updateMany({
					where: { id: order.id, version: order.version, status: "PENDING_PAYMENT" },
					data: { status: "PLACED", version: { increment: 1 } },
				});

				if (changed.count === 0) {
					return { kind: "conflict" as const };
				}

				await tx.orderEvent.create({
					data: {
						id: randomUUID(),
						orderId: order.id,
						version: order.version + 1,
						status: "PLACED",
						note: "Payment confirmed",
					},
				});

				order = await tx.order.findUniqueOrThrow({ where: { id: order.id } });
			}

			const updatedPayment = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });

			return { kind: "succeeded" as const, payment: updatedPayment, order };
		});
	},

	// Marks a payment failed/expired and cancels an unpaid order.
	async failPayment(paymentId: string, state: "FAILED" | "EXPIRED", reason: string) {
		return prisma.$transaction(async (tx) => {
			const payment = await tx.payment.findUnique({
				where: { id: paymentId },
				include: { order: true },
			});

			if (!payment) {
				return { kind: "not_found" as const };
			}

			if (payment.state === "SUCCEEDED") {
				return { kind: "already_succeeded" as const, payment };
			}

			if (payment.state === "FAILED" || payment.state === "EXPIRED" || payment.state === "REFUNDED") {
				return { kind: "terminal" as const, payment };
			}

			await tx.payment.update({
				where: { id: paymentId },
				data: { state, failureReason: reason, initiationStartedAt: null },
			});

			let order = payment.order;

			if (order.status === "PENDING_PAYMENT") {
				const changed = await tx.order.updateMany({
					where: { id: order.id, version: order.version, status: "PENDING_PAYMENT" },
					data: {
						status: "CANCELLED",
						cancelledAt: new Date(),
						cancellationReason: reason,
						version: { increment: 1 },
					},
				});

				if (changed.count === 0) {
					return { kind: "conflict" as const };
				}

				await tx.orderEvent.create({
					data: {
						id: randomUUID(),
						orderId: order.id,
						version: order.version + 1,
						status: "CANCELLED",
						note: reason,
					},
				});

				order = await tx.order.findUniqueOrThrow({ where: { id: order.id } });
			}

			const updatedPayment = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });

			return { kind: "failed" as const, payment: updatedPayment, order };
		});
	},
};
