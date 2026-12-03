import { randomUUID } from "node:crypto";
import { customerCartRepository } from "../repositories/customerCart.repository.ts";
import type { CustomerFailure } from "./customer.types.ts";

type CartMenuItem = NonNullable<
	Awaited<ReturnType<typeof customerCartRepository.findMenuItemForCart>>
>;

type SelectedOption = {
	optionId: string;
	name: string;
	priceDeltaFcfa: number;
	groupId: string;
	groupName: string;
};

// The empty cart shape returned before the customer adds anything.
function emptyCart() {
	return {
		id: null,
		restaurant: null,
		items: [],
		itemCount: 0,
		subtotalFcfa: 0,
		deliveryFeeFcfa: null,
		minOrderFcfa: 0,
		hasIssues: false,
		version: 0,
		updatedAt: null,
	};
}

// Checks required/min/max option rules and returns the price with add-ons.
function validateOptions(
	menuItem: CartMenuItem,
	optionIds: string[],
):
	| {
			ok: true;
			selected: SelectedOption[];
			unitPriceFcfa: number;
			optionsKey: string;
			optionsSnapshot: string | null;
	  }
	| CustomerFailure {
	const uniqueIds = [...new Set(optionIds)];
	const allOptions = menuItem.optionGroups.flatMap((group) =>
		group.options.map((option) => ({ option, group })),
	);
	const selected: SelectedOption[] = [];

	for (const optionId of uniqueIds) {
		const found = allOptions.find((entry) => entry.option.id === optionId);

		if (!found) {
			return {
				ok: false,
				status: 400,
				message: "One of the selected options does not belong to this item.",
			};
		}

		if (!found.option.isAvailable) {
			return {
				ok: false,
				status: 400,
				message: `The option "${found.option.name}" is not available right now.`,
			};
		}

		selected.push({
			optionId: found.option.id,
			name: found.option.name,
			priceDeltaFcfa: found.option.priceDeltaFcfa,
			groupId: found.group.id,
			groupName: found.group.name,
		});
	}

	// A required group behaves like minSelect 1.
	for (const group of menuItem.optionGroups) {
		const count = selected.filter((option) => option.groupId === group.id).length;
		const minimum = group.required ? Math.max(1, group.minSelect) : group.minSelect;

		if (count < minimum) {
			return {
				ok: false,
				status: 400,
				message: `Choose at least ${minimum} option(s) for "${group.name}".`,
			};
		}

		if (count > group.maxSelect) {
			return {
				ok: false,
				status: 400,
				message: `Choose at most ${group.maxSelect} option(s) for "${group.name}".`,
			};
		}
	}

	const unitPriceFcfa =
		menuItem.priceFcfa +
		selected.reduce((sum, option) => sum + option.priceDeltaFcfa, 0);
	const optionsKey = selected
		.map((option) => option.optionId)
		.sort()
		.join(",");
	const optionsSnapshot =
		selected.length === 0
			? null
			: JSON.stringify(
					selected.map((option) => ({
						optionId: option.optionId,
						name: option.name,
						priceDeltaFcfa: option.priceDeltaFcfa,
						group: option.groupName,
					})),
				);

	return { ok: true, selected, unitPriceFcfa, optionsKey, optionsSnapshot };
}

// Turns the database cart into the shape the customer app renders.
function buildCartResponse(
	cart: NonNullable<Awaited<ReturnType<typeof customerCartRepository.findCart>>>,
) {
	const items = cart.items.map((item) => {
		const currentUnitPriceFcfa =
			item.menuItem.priceFcfa +
			item.selectedOptions.reduce(
				(sum, selected) => sum + selected.option.priceDeltaFcfa,
				0,
			);
		const options = item.selectedOptions.map((selected) => ({
			id: selected.option.id,
			name: selected.option.name,
			priceDeltaFcfa: selected.priceDeltaFcfa,
			group: selected.option.group.name,
			isAvailable: selected.option.isAvailable,
		}));
		const isAvailable =
			item.menuItem.isAvailable &&
			item.menuItem.moderationStatus === "VISIBLE" &&
			item.menuItem.restaurant.status === "APPROVED" &&
			item.menuItem.restaurant.isOpen &&
			options.every((option) => option.isAvailable);

		return {
			id: item.id,
			menuItemId: item.menuItemId,
			name: item.menuItem.name,
			description: item.menuItem.description,
			imageUrl: item.menuItem.imageUrl,
			category: item.menuItem.category,
			quantity: item.quantity,
			unitPriceFcfa: item.unitPriceFcfa,
			currentUnitPriceFcfa,
			lineTotalFcfa: item.unitPriceFcfa * item.quantity,
			priceChanged: item.unitPriceFcfa !== currentUnitPriceFcfa,
			isAvailable,
			options,
		};
	});

	const restaurant = cart.restaurant
		? {
				...cart.restaurant,
				isAcceptingOrders:
					cart.restaurant.status === "APPROVED" && cart.restaurant.isOpen,
			}
		: null;

	return {
		id: cart.id,
		restaurant,
		items,
		itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
		subtotalFcfa: items.reduce((sum, item) => sum + item.lineTotalFcfa, 0),
		deliveryFeeFcfa: cart.restaurant?.deliveryFeeFcfa ?? null,
		minOrderFcfa: cart.restaurant?.minOrderFcfa ?? 0,
		hasIssues:
			!restaurant?.isAcceptingOrders ||
			items.some((item) => !item.isAvailable || item.priceChanged),
		version: cart.version,
		updatedAt: cart.updatedAt,
	};
}

// Returns the active cart, or an empty cart when nothing was added yet.
export async function getCart(customerId: string) {
	const cart = await customerCartRepository.findCart(customerId);

	return { ok: true as const, cart: cart ? buildCartResponse(cart) : emptyCart() };
}

// Adds an item, merging with the same item and options when possible.
export async function addItem(
	customerId: string,
	input: {
		menuItemId: string;
		quantity: number;
		optionIds: string[];
		confirmSwitch: boolean;
	},
): Promise<{ ok: true; cart: unknown; switched: boolean } | CustomerFailure> {
	const cart = await customerCartRepository.findOrCreateCart(customerId);
	const menuItem = await customerCartRepository.findMenuItemForCart(input.menuItemId);

	if (!menuItem) {
		return {
			ok: false,
			status: 404,
			message: "That menu item does not exist or is not available.",
		};
	}

	if (!menuItem.isAvailable) {
		return { ok: false, status: 400, message: "That item is not available right now." };
	}

	if (menuItem.restaurant.status !== "APPROVED" || !menuItem.restaurant.isOpen) {
		return {
			ok: false,
			status: 400,
			message: "That restaurant is not accepting orders right now.",
		};
	}

	const optionResult = validateOptions(menuItem, input.optionIds);

	if (!optionResult.ok) {
		return optionResult;
	}

	const newItem = {
		id: randomUUID(),
		menuItemId: menuItem.id,
		quantity: input.quantity,
		unitPriceFcfa: optionResult.unitPriceFcfa,
		optionsKey: optionResult.optionsKey,
		optionsSnapshot: optionResult.optionsSnapshot,
	};

	// The cart already belongs to another restaurant.
	if (cart.restaurantId && cart.restaurantId !== menuItem.restaurantId) {
		if (!input.confirmSwitch) {
			return {
				ok: false,
				status: 409,
				code: "RESTAURANT_MISMATCH",
				message:
					"Your cart contains items from another restaurant. Confirm the switch to clear it and add this item.",
				details: {
					currentRestaurant: cart.restaurant,
					newRestaurant: {
						id: menuItem.restaurant.id,
						name: menuItem.restaurant.name,
					},
				},
			};
		}

		// Confirmed switch: clear the old cart and add the new item atomically.
		await customerCartRepository.replaceCart(
			cart.id,
			menuItem.restaurantId,
			newItem,
			optionResult.selected,
		);

		const updated = await customerCartRepository.findCart(customerId);

		return {
			ok: true,
			cart: updated ? buildCartResponse(updated) : emptyCart(),
			switched: true,
		};
	}

	// The first item establishes the cart's restaurant.
	if (!cart.restaurantId) {
		await customerCartRepository.setCartRestaurant(cart.id, menuItem.restaurantId);
	}

	const existing = await customerCartRepository.findCartLine(
		cart.id,
		menuItem.id,
		optionResult.optionsKey,
	);

	if (existing) {
		await customerCartRepository.updateCartItem(existing.id, {
			quantity: Math.min(99, existing.quantity + input.quantity),
			unitPriceFcfa: optionResult.unitPriceFcfa,
			optionsKey: optionResult.optionsKey,
			optionsSnapshot: optionResult.optionsSnapshot,
		});
	} else {
		await customerCartRepository.createCartItem(
			{ ...newItem, cartId: cart.id },
			optionResult.selected,
		);
	}

	await customerCartRepository.touchCart(cart.id);

	const updated = await customerCartRepository.findCart(customerId);

	return {
		ok: true,
		cart: updated ? buildCartResponse(updated) : emptyCart(),
		switched: false,
	};
}

// Confirms a restaurant switch. The endpoint itself is the confirmation.
export async function switchRestaurant(
	customerId: string,
	input: { menuItemId: string; quantity: number; optionIds: string[] },
) {
	return addItem(customerId, { ...input, confirmSwitch: true });
}

// Changes the quantity or options of one cart line.
export async function updateItem(
	customerId: string,
	cartItemId: string,
	input: { quantity?: number; optionIds?: string[] },
): Promise<{ ok: true; cart: unknown } | CustomerFailure> {
	const item = await customerCartRepository.findCartItem(cartItemId);

	if (!item || item.cart.customerId !== customerId) {
		return { ok: false, status: 404, message: "That cart item does not exist." };
	}

	if (!item.menuItem.isAvailable) {
		return { ok: false, status: 400, message: "That item is not available right now." };
	}

	const optionIds = input.optionIds ?? item.selectedOptions.map((selected) => selected.optionId);
	const optionResult = validateOptions(item.menuItem, optionIds);

	if (!optionResult.ok) {
		return optionResult;
	}

	// Changing options must not create a duplicate line.
	if (optionResult.optionsKey !== item.optionsKey) {
		const duplicate = await customerCartRepository.findCartLine(
			item.cartId,
			item.menuItemId,
			optionResult.optionsKey,
		);

		if (duplicate && duplicate.id !== item.id) {
			return {
				ok: false,
				status: 409,
				message: "That item with those options is already in your cart.",
			};
		}
	}

	await customerCartRepository.updateCartItem(
		item.id,
		{
			quantity: input.quantity ?? item.quantity,
			unitPriceFcfa: optionResult.unitPriceFcfa,
			optionsKey: optionResult.optionsKey,
			optionsSnapshot: optionResult.optionsSnapshot,
		},
		optionResult.selected,
	);
	await customerCartRepository.touchCart(item.cartId);

	const cart = await customerCartRepository.findCart(customerId);

	return { ok: true, cart: cart ? buildCartResponse(cart) : emptyCart() };
}

// Removes one line. The last line also clears the restaurant association.
export async function removeItem(
	customerId: string,
	cartItemId: string,
): Promise<{ ok: true; cart: unknown } | CustomerFailure> {
	const item = await customerCartRepository.findCartItem(cartItemId);

	if (!item || item.cart.customerId !== customerId) {
		return { ok: false, status: 404, message: "That cart item does not exist." };
	}

	await customerCartRepository.deleteCartItem(item.id);

	const remaining = await customerCartRepository.countItems(item.cartId);

	if (remaining === 0) {
		await customerCartRepository.clearRestaurant(item.cartId);
	}

	await customerCartRepository.touchCart(item.cartId);

	const cart = await customerCartRepository.findCart(customerId);

	return { ok: true, cart: cart ? buildCartResponse(cart) : emptyCart() };
}

// Empties the whole cart.
export async function clearCart(customerId: string) {
	const cart = await customerCartRepository.findCart(customerId);

	if (cart) {
		await customerCartRepository.clearCart(cart.id);
	}

	return { ok: true as const, cart: emptyCart() };
}
