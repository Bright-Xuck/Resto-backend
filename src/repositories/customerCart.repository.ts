import { randomUUID } from "node:crypto";
import { prisma } from "../config/prisma.ts";
import { Prisma } from "../generated/prisma/client.ts";

// Everything the cart screen needs in one read.
const cartInclude = {
	restaurant: {
		select: {
			id: true,
			name: true,
			status: true,
			isOpen: true,
			address: true,
			offersDelivery: true,
			offersPickup: true,
			minOrderFcfa: true,
			deliveryFeeFcfa: true,
		},
	},
	items: {
		orderBy: { createdAt: "asc" },
		include: {
			menuItem: {
				select: {
					id: true,
					name: true,
					description: true,
					imageUrl: true,
					category: true,
					priceFcfa: true,
					isAvailable: true,
					moderationStatus: true,
					restaurantId: true,
					restaurant: {
						select: {
							id: true,
							name: true,
							status: true,
							isOpen: true,
							offersDelivery: true,
							offersPickup: true,
							minOrderFcfa: true,
							deliveryFeeFcfa: true,
						},
					},
				},
			},
			selectedOptions: {
				include: {
					option: {
						select: {
							id: true,
							name: true,
							priceDeltaFcfa: true,
							isAvailable: true,
							group: { select: { id: true, name: true } },
						},
					},
				},
			},
		},
	},
} satisfies Prisma.CartInclude;

type SelectedOptionInput = {
	optionId: string;
	priceDeltaFcfa: number;
};

type NewCartItem = {
	id: string;
	cartId: string;
	menuItemId: string;
	quantity: number;
	unitPriceFcfa: number;
	optionsKey: string;
	optionsSnapshot: string | null;
};

type RestoredOption = {
	optionId: string;
	priceDeltaFcfa: number;
};

// Reads the option snapshot saved on an order line. A bad snapshot becomes an
// empty option list so restoring a cart can never crash the request.
function parseOptionsSnapshot(value: string | null): RestoredOption[] {
	if (!value) {
		return [];
	}

	try {
		const parsed: unknown = JSON.parse(value);

		if (!Array.isArray(parsed)) {
			return [];
		}

		return parsed.flatMap((entry) => {
			if (!entry || typeof entry !== "object") {
				return [];
			}

			const optionId = (entry as { optionId?: unknown }).optionId;
			const priceDeltaFcfa = (entry as { priceDeltaFcfa?: unknown }).priceDeltaFcfa;

			if (typeof optionId !== "string" || typeof priceDeltaFcfa !== "number") {
				return [];
			}

			return [{ optionId, priceDeltaFcfa }];
		});
	} catch {
		return [];
	}
}

// Reads and changes the one active cart that belongs to a customer.
export const customerCartRepository = {
	findCart(customerId: string) {
		return prisma.cart.findUnique({
			where: { customerId },
			include: cartInclude,
		});
	},

	// Creates the cart on first use, or returns the existing one.
	findOrCreateCart(customerId: string) {
		return prisma.cart.upsert({
			where: { customerId },
			create: { id: randomUUID(), customerId },
			update: {},
			include: cartInclude,
		});
	},

	// Loads a menu item with its restaurant and option groups for validation.
	findMenuItemForCart(menuItemId: string) {
		return prisma.menuItem.findFirst({
			where: { id: menuItemId, moderationStatus: "VISIBLE" },
			include: {
				restaurant: {
					select: {
						id: true,
						name: true,
						status: true,
						isOpen: true,
						offersDelivery: true,
						offersPickup: true,
						minOrderFcfa: true,
						deliveryFeeFcfa: true,
					},
				},
				optionGroups: {
					include: { options: true },
				},
			},
		});
	},

	findCartItem(cartItemId: string) {
		return prisma.cartItem.findUnique({
			where: { id: cartItemId },
			include: {
				cart: { select: { id: true, customerId: true, restaurantId: true, version: true } },
				menuItem: {
					include: {
						optionGroups: { include: { options: true } },
						restaurant: {
							select: {
								id: true,
								name: true,
								status: true,
								isOpen: true,
								offersDelivery: true,
								offersPickup: true,
								minOrderFcfa: true,
								deliveryFeeFcfa: true,
							},
						},
					},
				},
				selectedOptions: true,
			},
		});
	},

	findCartLine(cartId: string, menuItemId: string, optionsKey: string) {
		return prisma.cartItem.findUnique({
			where: {
				cartId_menuItemId_optionsKey: { cartId, menuItemId, optionsKey },
			},
			include: { selectedOptions: true },
		});
	},

	// Creates a cart line and its selected options in one transaction.
	createCartItem(data: NewCartItem, options: SelectedOptionInput[]) {
		return prisma.$transaction(async (tx) => {
			const item = await tx.cartItem.create({ data });

			if (options.length > 0) {
				await tx.cartItemOption.createMany({
					data: options.map((option) => ({
						id: randomUUID(),
						cartItemId: item.id,
						optionId: option.optionId,
						priceDeltaFcfa: option.priceDeltaFcfa,
					})),
				});
			}

			return item;
		});
	},

	// Updates a line and replaces its options when new options are sent.
	updateCartItem(
		cartItemId: string,
		data: { quantity?: number; unitPriceFcfa?: number; optionsKey?: string; optionsSnapshot?: string | null },
		options?: SelectedOptionInput[],
	) {
		return prisma.$transaction(async (tx) => {
			const item = await tx.cartItem.update({
				where: { id: cartItemId },
				data,
			});

			if (options) {
				await tx.cartItemOption.deleteMany({ where: { cartItemId } });

				if (options.length > 0) {
					await tx.cartItemOption.createMany({
						data: options.map((option) => ({
							id: randomUUID(),
							cartItemId,
							optionId: option.optionId,
							priceDeltaFcfa: option.priceDeltaFcfa,
						})),
					});
				}
			}

			return item;
		});
	},

	deleteCartItem(cartItemId: string) {
		return prisma.cartItem.delete({ where: { id: cartItemId } });
	},

	// Removes every line and forgets the restaurant association.
	clearCart(cartId: string) {
		return prisma.$transaction(async (tx) => {
			await tx.cartItem.deleteMany({ where: { cartId } });

			return tx.cart.update({
				where: { id: cartId },
				data: { restaurantId: null, version: { increment: 1 } },
			});
		});
	},

	// Confirmed restaurant switch: clear the old lines and add the new one atomically.
	replaceCart(
		cartId: string,
		restaurantId: string,
		item: Omit<NewCartItem, "cartId">,
		options: SelectedOptionInput[],
	) {
		return prisma.$transaction(async (tx) => {
			await tx.cartItem.deleteMany({ where: { cartId } });

			await tx.cart.update({
				where: { id: cartId },
				data: { restaurantId, version: { increment: 1 } },
			});

			const created = await tx.cartItem.create({
				data: { ...item, cartId },
			});

			if (options.length > 0) {
				await tx.cartItemOption.createMany({
					data: options.map((option) => ({
						id: randomUUID(),
						cartItemId: created.id,
						optionId: option.optionId,
						priceDeltaFcfa: option.priceDeltaFcfa,
					})),
				});
			}

			return created;
		});
	},

	// Sets the restaurant when the first item is added to an empty cart.
	// The caller increments the cart version once after the whole change.
	setCartRestaurant(cartId: string, restaurantId: string) {
		return prisma.cart.update({
			where: { id: cartId },
			data: { restaurantId },
		});
	},

	countItems(cartId: string) {
		return prisma.cartItem.count({ where: { cartId } });
	},

	// Forgets the restaurant when the last line is removed.
	clearRestaurant(cartId: string) {
		return prisma.cart.update({
			where: { id: cartId },
			data: { restaurantId: null },
		});
	},

	// Marks the cart as changed so clients can detect a newer version.
	touchCart(cartId: string) {
		return prisma.cart.update({
			where: { id: cartId },
			data: { version: { increment: 1 } },
		});
	},

	// Puts the lines from a cancelled or failed checkout back into the cart.
	// It only runs when the cart is empty, so items added after checkout stay.
	restoreFromOrder(input: {
		cartId: string;
		restaurantId: string;
		items: Array<{
			menuItemId: string | null;
			quantity: number;
			unitPriceFcfa: number;
			optionsSnapshot: string | null;
		}>;
	}) {
		return prisma.$transaction(async (tx) => {
			const existing = await tx.cartItem.count({ where: { cartId: input.cartId } });

			if (existing > 0) {
				return { restored: false as const };
			}

			for (const item of input.items) {
				// A deleted menu item cannot be added back to the cart.
				if (!item.menuItemId) {
					continue;
				}

				const options = parseOptionsSnapshot(item.optionsSnapshot);
				const optionsKey = options
					.map((option) => option.optionId)
					.sort()
					.join(",");
				const cartItemId = randomUUID();

				await tx.cartItem.create({
					data: {
						id: cartItemId,
						cartId: input.cartId,
						menuItemId: item.menuItemId,
						quantity: item.quantity,
						unitPriceFcfa: item.unitPriceFcfa,
						optionsKey,
						optionsSnapshot: item.optionsSnapshot,
					},
				});

				if (options.length > 0) {
					await tx.cartItemOption.createMany({
						data: options.map((option) => ({
							id: randomUUID(),
							cartItemId,
							optionId: option.optionId,
							priceDeltaFcfa: option.priceDeltaFcfa,
						})),
					});
				}
			}

			await tx.cart.update({
				where: { id: input.cartId },
				data: { restaurantId: input.restaurantId, version: { increment: 1 } },
			});

			return { restored: true as const };
		});
	},

	// Removes all lines after checkout.
	deleteItems(cartId: string) {
		return prisma.cartItem.deleteMany({ where: { cartId } });
	},
};
