import type { Request, Response } from "express";
import {
	addFavourite,
	createReview,
	getMenuItem,
	getRestaurant,
	listFavourites,
	listRestaurantReviews,
	listRestaurants,
	removeFavourite,
} from "../services/customerCatalog.service.ts";
import {
	favouriteCreateSchema,
	idParamSchema,
	menuQuerySchema,
	restaurantListQuerySchema,
	reviewCreateSchema,
} from "../validations/customer.validation.ts";

// GET /api/restaurants - public restaurant discovery and search.
export async function getRestaurants(req: Request, res: Response) {
	const query = restaurantListQuerySchema.safeParse(req.query);

	if (!query.success) {
		res.status(400).json({ message: query.error.issues[0]?.message });
		return;
	}

	try {
		const response = await listRestaurants(
			{
				q: query.data.q,
				category: query.data.category,
				availability: query.data.availability,
			},
			query.data.page,
			query.data.limit,
		);

		res.status(200).json({
			restaurants: response.restaurants,
			total: response.total,
			page: response.page,
			limit: response.limit,
			totalPages: response.totalPages,
		});
	} catch (error) {
		console.error(error);
		res.status(500).json({ message: "We could not load restaurants. Please try again." });
	}
}

// GET /api/restaurants/:id - public restaurant details with its menu.
export async function getRestaurantById(req: Request, res: Response) {
	const params = idParamSchema.safeParse(req.params);

	if (!params.success) {
		res.status(400).json({ message: params.error.issues[0]?.message });
		return;
	}

	try {
		const response = await getRestaurant(params.data.id);

		if (!response.ok) {
			res.status(response.status).json({ message: response.message });
			return;
		}

		res.status(200).json({ restaurant: response.restaurant });
	} catch (error) {
		console.error(error);
		res.status(500).json({ message: "We could not load that restaurant. Please try again." });
	}
}

// GET /api/restaurants/:id/menu - public menu with an optional search term.
export async function getRestaurantMenu(req: Request, res: Response) {
	const params = idParamSchema.safeParse(req.params);
	const query = menuQuerySchema.safeParse(req.query);

	if (!params.success) {
		res.status(400).json({ message: params.error.issues[0]?.message });
		return;
	}

	if (!query.success) {
		res.status(400).json({ message: query.error.issues[0]?.message });
		return;
	}

	try {
		const response = await getRestaurant(params.data.id);

		if (!response.ok) {
			res.status(response.status).json({ message: response.message });
			return;
		}

		const restaurant = response.restaurant as {
			menuItems: { name: string; description: string | null; category: string | null }[];
			[key: string]: unknown;
		};
		const search = query.data.q?.toLowerCase();
		const category = query.data.category?.toLowerCase();
		const menuItems = restaurant.menuItems.filter((item) => {
			const matchesSearch =
				!search ||
				item.name.toLowerCase().includes(search) ||
				(item.description ?? "").toLowerCase().includes(search);
			const matchesCategory = !category || (item.category ?? "").toLowerCase() === category;

			return matchesSearch && matchesCategory;
		});

		res.status(200).json({ menu: { ...restaurant, menuItems } });
	} catch (error) {
		console.error(error);
		res.status(500).json({ message: "We could not load that menu. Please try again." });
	}
}

// GET /api/menu-items/:id - public details for one menu item.
export async function getMenuItemById(req: Request, res: Response) {
	const params = idParamSchema.safeParse(req.params);

	if (!params.success) {
		res.status(400).json({ message: params.error.issues[0]?.message });
		return;
	}

	try {
		const response = await getMenuItem(params.data.id);

		if (!response.ok) {
			res.status(response.status).json({ message: response.message });
			return;
		}

		res.status(200).json({ menuItem: response.menuItem });
	} catch (error) {
		console.error(error);
		res.status(500).json({ message: "We could not load that menu item. Please try again." });
	}
}

// GET /api/restaurants/:id/reviews - public reviews and rating summary.
export async function getRestaurantReviews(req: Request, res: Response) {
	const params = idParamSchema.safeParse(req.params);
	const query = restaurantListQuerySchema.safeParse(req.query);

	if (!params.success) {
		res.status(400).json({ message: params.error.issues[0]?.message });
		return;
	}

	if (!query.success) {
		res.status(400).json({ message: query.error.issues[0]?.message });
		return;
	}

	try {
		const response = await listRestaurantReviews(
			params.data.id,
			query.data.page,
			query.data.limit,
		);

		res.status(200).json({
			reviews: response.reviews,
			total: response.total,
			averageRating: response.averageRating,
			ratingCount: response.ratingCount,
			page: response.page,
			limit: response.limit,
			totalPages: response.totalPages,
		});
	} catch (error) {
		console.error(error);
		res.status(500).json({ message: "We could not load reviews. Please try again." });
	}
}

// POST /api/orders/:id/review - reviews one of the customer's completed orders.
export async function createOrderReview(req: Request, res: Response) {
	const params = idParamSchema.safeParse(req.params);
	const body = reviewCreateSchema.safeParse(req.body);

	if (!params.success) {
		res.status(400).json({ message: params.error.issues[0]?.message });
		return;
	}

	if (!body.success) {
		res.status(400).json({ message: body.error.issues[0]?.message });
		return;
	}

	try {
		const response = await createReview(req.user!.sub, params.data.id, body.data);

		if (!response.ok) {
			res.status(response.status).json({ message: response.message });
			return;
		}

		res.status(201).json({
			message: "Thank you for your review.",
			review: response.review,
		});
	} catch (error) {
		console.error(error);
		res.status(500).json({ message: "We could not save your review. Please try again." });
	}
}

// GET /api/favourites - lists the customer's saved restaurants and items.
export async function getFavourites(req: Request, res: Response) {
	try {
		const response = await listFavourites(req.user!.sub);

		res.status(200).json({ favourites: response.favourites });
	} catch (error) {
		console.error(error);
		res.status(500).json({ message: "We could not load your favourites. Please try again." });
	}
}

// POST /api/favourites - saves a restaurant or menu item.
export async function addMyFavourite(req: Request, res: Response) {
	const body = favouriteCreateSchema.safeParse(req.body);

	if (!body.success) {
		res.status(400).json({ message: body.error.issues[0]?.message });
		return;
	}

	try {
		const response = await addFavourite(req.user!.sub, body.data);

		if (!response.ok) {
			res.status(response.status).json({ message: response.message });
			return;
		}

		res.status(response.alreadySaved ? 200 : 201).json({
			message: response.alreadySaved
				? "That is already in your favourites."
				: "Added to your favourites.",
			favourite: response.favourite,
		});
	} catch (error) {
		console.error(error);
		res.status(500).json({ message: "We could not save that favourite. Please try again." });
	}
}

// DELETE /api/favourites/:id - removes one saved favourite.
export async function deleteMyFavourite(req: Request, res: Response) {
	const params = idParamSchema.safeParse(req.params);

	if (!params.success) {
		res.status(400).json({ message: params.error.issues[0]?.message });
		return;
	}

	try {
		const response = await removeFavourite(req.user!.sub, params.data.id);

		if (!response.ok) {
			res.status(response.status).json({ message: response.message });
			return;
		}

		res.status(200).json({ message: "Removed from your favourites." });
	} catch (error) {
		console.error(error);
		res.status(500).json({ message: "We could not remove that favourite. Please try again." });
	}
}
