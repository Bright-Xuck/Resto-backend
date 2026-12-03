import { prisma } from "../config/prisma.ts";

// Fields a customer is allowed to see about their own account.
const publicUserSelect = {
	id: true,
	type: true,
	status: true,
	email: true,
	emailVerifiedAt: true,
	phone: true,
	phoneVerifiedAt: true,
	fullName: true,
	locale: true,
	createdAt: true,
	updatedAt: true,
} as const;

// Reads and updates the customer profile and saved addresses.
export const customerProfileRepository = {
	findUser(userId: string) {
		return prisma.user.findFirst({
			where: { id: userId, deletedAt: null },
			select: publicUserSelect,
		});
	},

	updateUser(userId: string, data: { fullName?: string; locale?: string }) {
		return prisma.user.update({
			where: { id: userId },
			data,
			select: publicUserSelect,
		});
	},

	listAddresses(userId: string) {
		return prisma.address.findMany({
			where: { userId, deletedAt: null },
			orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
		});
	},

	findAddress(userId: string, addressId: string) {
		return prisma.address.findFirst({
			where: { id: addressId, userId, deletedAt: null },
		});
	},

	// Saves a new address. Only one address can be the default.
	createAddress(
		userId: string,
		data: {
			id: string;
			label?: string;
			recipientName: string;
			phone: string;
			street: string;
			city: string;
			landmarkNote: string;
			isDefault: boolean;
		},
	) {
		return prisma.$transaction(async (tx) => {
			if (data.isDefault) {
				await tx.address.updateMany({
					where: { userId, isDefault: true, deletedAt: null },
					data: { isDefault: false },
				});
			}

			return tx.address.create({
				data: { ...data, userId },
			});
		});
	},

	// Updates an owned address and keeps the single-default rule.
	updateAddress(
		userId: string,
		addressId: string,
		data: {
			label?: string;
			recipientName?: string;
			phone?: string;
			street?: string;
			city?: string;
			landmarkNote?: string;
			isDefault?: boolean;
		},
	) {
		return prisma.$transaction(async (tx) => {
			if (data.isDefault) {
				await tx.address.updateMany({
					where: { userId, isDefault: true, deletedAt: null, NOT: { id: addressId } },
					data: { isDefault: false },
				});
			}

			return tx.address.update({
				where: { id: addressId },
				data,
			});
		});
	},

	// Soft-deletes an address. If it was the default, the newest remaining
	// address becomes the new default so checkout still has a suggestion.
	async softDeleteAddress(userId: string, addressId: string): Promise<boolean> {
		return prisma.$transaction(async (tx) => {
			const address = await tx.address.findFirst({
				where: { id: addressId, userId, deletedAt: null },
			});

			if (!address) {
				return false;
			}

			await tx.address.update({
				where: { id: addressId },
				data: { deletedAt: new Date(), isDefault: false },
			});

			if (address.isDefault) {
				const next = await tx.address.findFirst({
					where: { userId, deletedAt: null },
					orderBy: { createdAt: "desc" },
				});

				if (next) {
					await tx.address.update({
						where: { id: next.id },
						data: { isDefault: true },
					});
				}
			}

			return true;
		});
	},
};
