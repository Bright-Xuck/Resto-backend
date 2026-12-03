import { randomUUID } from "node:crypto";
import { customerCatalogRepository } from "../repositories/customerCatalog.repository.ts";
import type { CustomerFailure } from "./customer.types.ts";

// Adds the average rating to a restaurant that already includes review ratings.
function withRating<T extends { reviews: { rating: number }[] }>(restaurant: T) {
	const { reviews, ...rest } = restaurant;

	return {
		...rest,
		rating:
			reviews.length === 0
				? null
				: Math.round(
						(reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length) * 10,
					) / 10,
	};
}

// Lists approved restaurants for discovery and search.
export async function listRestaurants(
	filters: { q?: string; category?: string; availability?: "open" | "closed" },
	page: number,
	limit: number,
) {
	const { restaurants, total } = await customerCatalogRepository.listRestaurants(
		filters,
		page,
		limit,
	);

	return {
		ok: true as const,
		restaurants,
		total,
		page,
		limit,
		totalPages: Math.ceil(total / limit),
	};
}

// Loads one restaurant with its menu and rating.
export async function getRestaurant(restaurantId: string) {
	const restaurant = await customerCatalogRepository.findRestaurant(restaurantId);

	if (!restaurant) {
		return {
			ok: false as const,
			status: 404,
			message: "That restaurant does not exist or is not available.",
		};
	}

	return { ok: true as const, restaurant: withRating(restaurant) };
}

// Loads one visible menu item with its options.
export async function getMenuItem(menuItemId: string) {
	const menuItem = await customerCatalogRepository.findMenuItem(menuItemId);

	if (!menuItem) {
		return {
			ok: false as const,
			status: 404,
			message: "That menu item does not exist or is not available.",
		};
	}

	return { ok: true as const, menuItem };
}

// Lists reviews and the rating summary for one restaurant.
export async function listRestaurantReviews(
	restaurantId: string,
	page: number,
	limit: number,
) {
	const result = await customerCatalogRepository.listRestaurantReviews(
		restaurantId,
		page,
		limit,
	);

	return {
		ok: true as const,
		...result,
		page,
		limit,
		totalPages: Math.ceil(result.total / limit),
	};
}

// Saves a review for one of the customer's completed orders.
export async function createReview(
	customerId: string,
	orderId: string,
	data: { rating: number; comment?: string },
): Promise<{ ok: true; review: unknown } | CustomerFailure> {
	const order = await customerCatalogRepository.findCompletedOrder(orderId, customerId);

	if (!order) {
		return {
			ok: false,
			status: 404,
			message: "You can only review one of your completed orders.",
		};
	}

	if (order.review) {
		return { ok: false, status: 409, message: "This order already has a review." };
	}

	const review = await customerCatalogRepository.createReview({
		id: randomUUID(),
		orderId: order.id,
		customerId,
		restaurantId: order.restaurantId,
		rating: data.rating,
		comment: data.comment,
	});

	return { ok: true, review };
}

// Lists the customer's saved restaurants and menu items.
export async function listFavourites(customerId: string) {
	const favourites = await customerCatalogRepository.listFavourites(customerId);

	return { ok: true as const, favourites };
}

// Saves a restaurant or menu item to the customer's favourites.
export async function addFavourite(
	customerId: string,
	input: { restaurantId?: string; menuItemId?: string },
): Promise<{ ok: true; favourite: unknown; alreadySaved: boolean } | CustomerFailure> {
	const target = await customerCatalogRepository.findFavouriteTarget(input);

	if (!target) {
		return {
			ok: false,
			status: 404,
			message: "That restaurant or menu item is not available.",
		};
	}

	const existing = await customerCatalogRepository.findExistingFavourite(customerId, input);

	if (existing) {
		return { ok: true, favourite: existing, alreadySaved: true };
	}

	const favourite = await customerCatalogRepository.createFavourite({
		id: randomUUID(),
		customerId,
		restaurantId: input.restaurantId,
		menuItemId: input.menuItemId,
	});

	return { ok: true, favourite, alreadySaved: false };
}

// Removes one of the customer's favourites.
export async function removeFavourite(
	customerId: string,
	favouriteId: string,
): Promise<{ ok: true } | CustomerFailure> {
	const favourite = await customerCatalogRepository.findFavourite(customerId, favouriteId);

	if (!favourite) {
		return { ok: false, status: 404, message: "That favourite does not exist." };
	}

	await customerCatalogRepository.deleteFavourite(favouriteId);

	return { ok: true };
}
