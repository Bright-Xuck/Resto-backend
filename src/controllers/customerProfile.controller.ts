import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import {
	createAddress,
	deleteAddress,
	getProfile,
	listAddresses,
	updateAddress,
	updateProfile,
} from "../services/customerProfile.service.ts";
import {
	addressCreateSchema,
	addressUpdateSchema,
	idParamSchema,
	profileUpdateSchema,
} from "../validations/customer.validation.ts";

// GET /api/me - returns the signed-in customer's profile.
export async function getMyProfile(req: Request, res: Response) {
	try {
		const response = await getProfile(req.user!.sub);

		if (!response.ok) {
			res.status(response.status).json({ message: response.message });
			return;
		}

		res.status(200).json({ user: response.user });
	} catch (error) {
		console.error(error);
		res.status(500).json({ message: "We could not load your profile. Please try again." });
	}
}

// PATCH /api/me - updates the customer's name or language.
export async function updateMyProfile(req: Request, res: Response) {
	const body = profileUpdateSchema.safeParse(req.body);

	if (!body.success) {
		res.status(400).json({ message: body.error.issues[0]?.message });
		return;
	}

	try {
		const response = await updateProfile(req.user!.sub, body.data);

		if (!response.ok) {
			res.status(response.status).json({ message: response.message });
			return;
		}

		res.status(200).json({
			message: "Your profile was updated.",
			user: response.user,
		});
	} catch (error) {
		console.error(error);
		res.status(500).json({ message: "We could not update your profile. Please try again." });
	}
}

// GET /api/me/addresses - lists the customer's saved delivery addresses.
export async function getMyAddresses(req: Request, res: Response) {
	try {
		const response = await listAddresses(req.user!.sub);

		res.status(200).json({ addresses: response.addresses });
	} catch (error) {
		console.error(error);
		res.status(500).json({ message: "We could not load your addresses. Please try again." });
	}
}

// POST /api/me/addresses - saves a new delivery address.
export async function createMyAddress(req: Request, res: Response) {
	const body = addressCreateSchema.safeParse(req.body);

	if (!body.success) {
		res.status(400).json({ message: body.error.issues[0]?.message });
		return;
	}

	try {
		const response = await createAddress(req.user!.sub, {
			id: randomUUID(),
			...body.data,
		});

		res.status(201).json({
			message: "Your address was saved.",
			address: response.address,
		});
	} catch (error) {
		console.error(error);
		res.status(500).json({ message: "We could not save that address. Please try again." });
	}
}

// PATCH /api/me/addresses/:id - edits a saved address.
export async function updateMyAddress(req: Request, res: Response) {
	const params = idParamSchema.safeParse(req.params);
	const body = addressUpdateSchema.safeParse(req.body);

	if (!params.success) {
		res.status(400).json({ message: params.error.issues[0]?.message });
		return;
	}

	if (!body.success) {
		res.status(400).json({ message: body.error.issues[0]?.message });
		return;
	}

	try {
		const response = await updateAddress(req.user!.sub, params.data.id, body.data);

		if (!response.ok) {
			res.status(response.status).json({ message: response.message });
			return;
		}

		res.status(200).json({
			message: "Your address was updated.",
			address: response.address,
		});
	} catch (error) {
		console.error(error);
		res.status(500).json({ message: "We could not update that address. Please try again." });
	}
}

// DELETE /api/me/addresses/:id - removes a saved address.
export async function deleteMyAddress(req: Request, res: Response) {
	const params = idParamSchema.safeParse(req.params);

	if (!params.success) {
		res.status(400).json({ message: params.error.issues[0]?.message });
		return;
	}

	try {
		const response = await deleteAddress(req.user!.sub, params.data.id);

		if (!response.ok) {
			res.status(response.status).json({ message: response.message });
			return;
		}

		res.status(200).json({ message: "Your address was removed." });
	} catch (error) {
		console.error(error);
		res.status(500).json({ message: "We could not remove that address. Please try again." });
	}
}
