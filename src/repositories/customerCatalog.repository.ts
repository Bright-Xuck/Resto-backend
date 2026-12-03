import { prisma } from "../config/prisma.ts";

// Reads the public restaurant and menu catalogue for customers.
export const customerCatalogRepository = {
	// Lists approved restaurants with a search term and optional filters.
	async listRestaurants(
		filters: { q?: string; category?: string; availability?: "open" | "closed" },
		page: number,
		limit: number,
	) {
		const where = {
			status: "APPROVED" as const,
			...(filters.category
				? { category: { equals: filters.category, mode: "insensitive" as const } }
				: {}),
			...(filters.availability
				? { isOpen: filters.availability === "open" }
				: {}),
			...(filters.q
				? {
						OR: [
							{ name: { contains: filters.q, mode: "insensitive" as const } },
							{ category: { contains: filters.q, mode: "insensitive" as const } },
							{ description: { contains: filters.q, mode: "insensitive" as const } },
							{ address: { contains: filters.q, mode: "insensitive" as const } },
						],
					}
				: {}),
		};

		const [restaurants, total] = await prisma.$transaction([
			prisma.restaurant.findMany({
				where,
				orderBy: [{ isOpen: "desc" }, { name: "asc" }],
				skip: (page - 1) * limit,
				take: limit,
				select: {
					id: true,
					name: true,
					category: true,
					description: true,
					imageUrl: true,
					address: true,
					isOpen: true,
					offersDelivery: true,
					offersPickup: true,
					minOrderFcfa: true,
					deliveryFeeFcfa: true,
					deliveryRadiusKm: true,
					_count: { select: { menuItems: true, reviews: true } },
					reviews: { select: { rating: true } },
				},
			}),
			prisma.restaurant.count({ where }),
		]);

		// The pilot has few restaurants, so averaging the small rating lists is fine.
		const withRatings = restaurants.map(({ reviews, ...restaurant }) => ({
			...restaurant,
			rating:
				reviews.length === 0
					? null
					: Math.round(
							(reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length) *
								10,
						) / 10,
		}));

		return { restaurants: withRatings, total };
	},

	// Loads one approved restaurant with its visible menu.
	// Only public fields are selected so owner and commission data never leak.
	findRestaurant(restaurantId: string) {
		return prisma.restaurant.findFirst({
			where: { id: restaurantId, status: "APPROVED" },
			select: {
				id: true,
				name: true,
				category: true,
				description: true,
				imageUrl: true,
				address: true,
				isOpen: true,
				offersDelivery: true,
				offersPickup: true,
				minOrderFcfa: true,
				deliveryFeeFcfa: true,
				deliveryRadiusKm: true,
				menuItems: {
					where: { moderationStatus: "VISIBLE" },
					orderBy: [{ category: "asc" }, { name: "asc" }],
					select: {
						id: true,
						restaurantId: true,
						name: true,
						description: true,
						imageUrl: true,
						category: true,
						priceFcfa: true,
						isAvailable: true,
						moderationStatus: true,
						optionGroups: {
							orderBy: { name: "asc" },
							select: {
								id: true,
								menuItemId: true,
								name: true,
								required: true,
								minSelect: true,
								maxSelect: true,
								options: {
									orderBy: { name: "asc" },
									select: {
										id: true,
										groupId: true,
										name: true,
										priceDeltaFcfa: true,
										isAvailable: true,
										createdAt: true,
									},
								},
							},
						},
					},
				},
				reviews: { select: { rating: true } },
			},
		});
	},

	// Loads one visible menu item with its options.
	findMenuItem(menuItemId: string) {
		return prisma.menuItem.findFirst({
			where: { id: menuItemId, moderationStatus: "VISIBLE" },
			include: {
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
				optionGroups: {
					orderBy: { name: "asc" },
					include: { options: { orderBy: { name: "asc" } } },
				},
			},
		});
	},

	// Lists reviews for one restaurant and its rating summary.
	async listRestaurantReviews(restaurantId: string, page: number, limit: number) {
		const [reviews, total, summary] = await prisma.$transaction([
			prisma.review.findMany({
				where: { restaurantId },
				orderBy: { createdAt: "desc" },
				skip: (page - 1) * limit,
				take: limit,
				include: {
					customer: { select: { fullName: true } },
					order: { select: { reference: true } },
				},
			}),
			prisma.review.count({ where: { restaurantId } }),
			prisma.review.aggregate({
				where: { restaurantId },
				_avg: { rating: true },
				_count: { _all: true },
			}),
		]);

		return {
			reviews,
			total,
			averageRating:
				summary._avg.rating === null ? null : Math.round(summary._avg.rating * 10) / 10,
			ratingCount: summary._count._all,
		};
	},

	// Finds the customer's completed order before a review is saved.
	findCompletedOrder(orderId: string, customerId: string) {
		return prisma.order.findFirst({
			where: { id: orderId, customerId, status: "COMPLETED" },
			include: { review: true },
		});
	},

	createReview(data: {
		id: string;
		orderId: string;
		customerId: string;
		restaurantId: string;
		rating: number;
		comment?: string;
	}) {
		return prisma.review.create({
			data,
			include: { restaurant: { select: { id: true, name: true } } },
		});
	},

	// Lists saved restaurants and items for one customer.
	listFavourites(customerId: string) {
		return prisma.favourite.findMany({
			where: { customerId },
			orderBy: { createdAt: "desc" },
			include: {
				restaurant: {
					select: {
						id: true,
						name: true,
						category: true,
						imageUrl: true,
						address: true,
						status: true,
						isOpen: true,
					},
				},
				menuItem: {
					select: {
						id: true,
						name: true,
						priceFcfa: true,
						imageUrl: true,
						isAvailable: true,
						moderationStatus: true,
						restaurant: {
							select: { id: true, name: true, status: true, isOpen: true },
						},
					},
				},
			},
		});
	},

	// Checks that the favourite target exists and is visible to customers.
	async findFavouriteTarget(input: { restaurantId?: string; menuItemId?: string }) {
		if (input.restaurantId) {
			const restaurant = await prisma.restaurant.findFirst({
				where: { id: input.restaurantId, status: "APPROVED" },
				select: { id: true, name: true },
			});

			return restaurant ? { type: "restaurant" as const, target: restaurant } : null;
		}

		if (input.menuItemId) {
			const menuItem = await prisma.menuItem.findFirst({
				where: { id: input.menuItemId, moderationStatus: "VISIBLE" },
				select: {
					id: true,
					name: true,
					restaurant: { select: { id: true, name: true, status: true } },
				},
			});

			return menuItem ? { type: "menuItem" as const, target: menuItem } : null;
		}

		return null;
	},

	findExistingFavourite(customerId: string, input: { restaurantId?: string; menuItemId?: string }) {
		return prisma.favourite.findFirst({
			where: {
				customerId,
				...(input.restaurantId
					? { restaurantId: input.restaurantId }
					: { menuItemId: input.menuItemId }),
			},
		});
	},

	createFavourite(data: {
		id: string;
		customerId: string;
		restaurantId?: string;
		menuItemId?: string;
	}) {
		return prisma.favourite.create({ data });
	},

	findFavourite(customerId: string, favouriteId: string) {
		return prisma.favourite.findFirst({
			where: { id: favouriteId, customerId },
		});
	},

	deleteFavourite(favouriteId: string) {
		return prisma.favourite.delete({ where: { id: favouriteId } });
	},
};
