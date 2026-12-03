// Shared failure shape for customer services. Controllers turn this into a JSON
// response with the exact status and message, so nothing generic is returned.
export type CustomerFailure = {
	ok: false;
	status: number;
	message: string;
	code?: string;
	details?: unknown;
};
