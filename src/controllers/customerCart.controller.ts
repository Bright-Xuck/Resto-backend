import type { Request, Response } from "express";
import {
	addItem,
	clearCart,
	getCart,
	removeItem,
	switchRestaurant,
	updateItem,
} from "../services/customerCart.service.ts";
import {
	cartAddSchema,
	cartSwitchSchema,
	cartUpdateSchema,
	idParamSchema,
} from "../validations/customer.validation.ts";

// GET /api/cart - returns the customer's active cart.
export async function getMyCart(req: Request, res: Response) {
	try {
		const response = await getCart(req.user!.sub);

		res.status(200).json({ cart: response.cart });
	} catch (error) {
		console.error(error);
		res.status(500).json({ message: "We could not load your cart. Please try again." });
	}
}

// POST /api/cart/items - adds an item, or reports a restaurant mismatch.
export async function addCartItem(req: Request, res: Response) {
	const body = cartAddSchema.safeParse(req.body);

	if (!body.success) {
		res.status(400).json({ message: body.error.issues[0]?.message });
		return;
	}

	try {
		const response = await addItem(req.user!.sub, body.data);

		if (!response.ok) {
			res.status(response.status).json({
				message: response.message,
				...(response.code ? { code: response.code } : {}),
				...(response.details ? { details: response.details } : {}),
			});
			return;
		}

		res.status(200).json({
			message: response.switched
				? "Your cart was cleared and the new item was added."
				: "Item added to your cart.",
			cart: response.cart,
		});
	} catch (error) {
		console.error(error);
		res.status(500).json({ message: "We could not update your cart. Please try again." });
	}
}

// POST /api/cart/switch - confirms clearing the cart for another restaurant.
export async function switchCartRestaurant(req: Request, res: Response) {
	const body = cartSwitchSchema.safeParse(req.body);

	if (!body.success) {
		res.status(400).json({ message: body.error.issues[0]?.message });
		return;
	}

	try {
		const response = await switchRestaurant(req.user!.sub, body.data);

		if (!response.ok) {
			res.status(response.status).json({
				message: response.message,
				...(response.code ? { code: response.code } : {}),
				...(response.details ? { details: response.details } : {}),
			});
			return;
		}

		res.status(200).json({
			message: "Your cart was cleared and the new item was added.",
			cart: response.cart,
		});
	} catch (error) {
		console.error(error);
		res.status(500).json({ message: "We could not switch your cart. Please try again." });
	}
}

// PATCH /api/cart/items/:id - changes a cart line's quantity or options.
export async function updateCartItem(req: Request, res: Response) {
	const params = idParamSchema.safeParse(req.params);
	const body = cartUpdateSchema.safeParse(req.body);

	if (!params.success) {
		res.status(400).json({ message: params.error.issues[0]?.message });
		return;
	}

	if (!body.success) {
		res.status(400).json({ message: body.error.issues[0]?.message });
		return;
	}

	try {
		const response = await updateItem(req.user!.sub, params.data.id, body.data);

		if (!response.ok) {
			res.status(response.status).json({
				message: response.message,
				...(response.code ? { code: response.code } : {}),
				...(response.details ? { details: response.details } : {}),
			});
			return;
		}

		res.status(200).json({
			message: "Your cart was updated.",
			cart: response.cart,
		});
	} catch (error) {
		console.error(error);
		res.status(500).json({ message: "We could not update your cart. Please try again." });
	}
}

// DELETE /api/cart/items/:id - removes one cart line.
export async function deleteCartItem(req: Request, res: Response) {
	const params = idParamSchema.safeParse(req.params);

	if (!params.success) {
		res.status(400).json({ message: params.error.issues[0]?.message });
		return;
	}

	try {
		const response = await removeItem(req.user!.sub, params.data.id);

		if (!response.ok) {
			res.status(response.status).json({ message: response.message });
			return;
		}

		res.status(200).json({
			message: "Item removed from your cart.",
			cart: response.cart,
		});
	} catch (error) {
		console.error(error);
		res.status(500).json({ message: "We could not update your cart. Please try again." });
	}
}

// DELETE /api/cart - empties the whole cart.
export async function clearMyCart(req: Request, res: Response) {
	try {
		const response = await clearCart(req.user!.sub);

		res.status(200).json({
			message: "Your cart is now empty.",
			cart: response.cart,
		});
	} catch (error) {
		console.error(error);
		res.status(500).json({ message: "We could not clear your cart. Please try again." });
	}
}
