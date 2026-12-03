import { customerProfileRepository } from "../repositories/customerProfile.repository.ts";
import type { CustomerFailure } from "./customer.types.ts";

// Returns the signed-in customer's profile.
export async function getProfile(userId: string) {
	const user = await customerProfileRepository.findUser(userId);

	if (!user) {
		return { ok: false as const, status: 404, message: "That account does not exist." };
	}

	return { ok: true as const, user };
}

// Updates the fields a customer may change about themselves.
export async function updateProfile(
	userId: string,
	data: { fullName?: string; locale?: string },
): Promise<{ ok: true; user: unknown } | CustomerFailure> {
	const existing = await customerProfileRepository.findUser(userId);

	if (!existing) {
		return { ok: false, status: 404, message: "That account does not exist." };
	}

	const user = await customerProfileRepository.updateUser(userId, data);

	return { ok: true, user };
}

// Lists the customer's saved delivery addresses.
export async function listAddresses(userId: string) {
	const addresses = await customerProfileRepository.listAddresses(userId);

	return { ok: true as const, addresses };
}

// Saves a new delivery address.
export async function createAddress(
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
	const address = await customerProfileRepository.createAddress(userId, data);

	return { ok: true as const, address };
}

// Edits an owned address.
export async function updateAddress(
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
): Promise<{ ok: true; address: unknown } | CustomerFailure> {
	const existing = await customerProfileRepository.findAddress(userId, addressId);

	if (!existing) {
		return { ok: false, status: 404, message: "That saved address does not exist." };
	}

	const address = await customerProfileRepository.updateAddress(userId, addressId, data);

	return { ok: true, address };
}

// Removes an address from the customer's saved list.
export async function deleteAddress(
	userId: string,
	addressId: string,
): Promise<{ ok: true } | CustomerFailure> {
	const deleted = await customerProfileRepository.softDeleteAddress(userId, addressId);

	if (!deleted) {
		return { ok: false, status: 404, message: "That saved address does not exist." };
	}

	return { ok: true };
}
