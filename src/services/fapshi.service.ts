import { randomUUID, timingSafeEqual } from "node:crypto";

// Fapshi is the payment gateway used for online checkout.
// Set PAYMENT_MODE=mock for local tests and PAYMENT_MODE=fapshi for the real API.
// The Fapshi docs used here: https://docs.fapshi.com/en/api-reference
export type PaymentMode = "mock" | "fapshi";

// Fapshi's transaction states.
export type FapshiStatus = "CREATED" | "PENDING" | "SUCCESSFUL" | "FAILED" | "EXPIRED";

type InitiatePaymentInput = {
	amountFcfa: number;
	externalId: string;
	customerId: string;
	email?: string | null;
	message?: string;
};

type InitiatePaymentResult = {
	provider: "MOCK" | "FAPSHI";
	providerRef: string;
	paymentLink: string | null;
	state: "PENDING" | "SUCCEEDED";
	expiresAt: Date;
};

// Fapshi can fail before or after it creates a transaction. The caller must know
// which case it is: a definitive refusal is safe to cancel, an uncertain one
// must be reconciled with Fapshi before trying again.
export type InitiatePaymentOutcome =
	| { ok: true; result: InitiatePaymentResult }
	| { ok: false; uncertain: boolean; message: string };

type StatusResult =
	| { ok: true; status: FapshiStatus; transaction: Record<string, unknown> }
	| { ok: false; status: number; message: string };

type UserTransactionsResult =
	| { ok: true; transactions: Record<string, unknown>[] }
	| { ok: false; status: number; message: string };

type TransactionLookupResult =
	| { ok: true; transaction: Record<string, unknown> | null }
	| { ok: false; status: number; message: string };

// Read the mode on every call so a test can switch it without a restart.
// An explicit PAYMENT_MODE always wins. Without it, production uses Fapshi so
// a deploy can never silently accept mock payments, while local dev uses mock.
export function getPaymentMode(): PaymentMode {
	const value = process.env.PAYMENT_MODE?.trim().toLowerCase();

	if (value === "fapshi" || value === "mock") {
		return value;
	}

	return process.env.NODE_ENV === "production" ? "fapshi" : "mock";
}

// Reads the Fapshi settings and stops early when a real call is not configured.
function fapshiConfig() {
	const baseUrl = (process.env.FAPSHI_BASE_URL ?? "https://sandbox.fapshi.com").replace(
		/\/$/,
		"",
	);
	const apiUser = process.env.FAPSHI_API_USER;
	const apiKey = process.env.FAPSHI_API_KEY;

	if (!apiUser || !apiKey) {
		throw new Error(
			"FAPSHI_API_USER and FAPSHI_API_KEY must be set when PAYMENT_MODE=fapshi.",
		);
	}

	return { baseUrl, apiUser, apiKey };
}

// Fapshi responses can be objects or arrays. This keeps the checks explicit.
function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Fapshi puts a readable reason in `message` on both success and error bodies.
function responseMessage(body: unknown): string | undefined {
	if (isRecord(body) && typeof body.message === "string") {
		return body.message;
	}

	return undefined;
}

// Calls one Fapshi endpoint with the required authentication headers.
async function fapshiFetch(path: string, init: RequestInit = {}) {
	const { baseUrl, apiUser, apiKey } = fapshiConfig();
	const response = await fetch(`${baseUrl}${path}`, {
		...init,
		headers: {
			"Content-Type": "application/json",
			apiuser: apiUser,
			apikey: apiKey,
			...(init.headers ?? {}),
		},
		signal: AbortSignal.timeout(20_000),
	});

	let body: unknown = {};

	try {
		body = await response.json();
	} catch {
		// Some error pages are not JSON. The status code is enough below.
	}

	return { response, body };
}

// Fapshi's hosted checkout link is built from the transaction id. The docs do
// not include the link when a transaction is looked up, so we rebuild it after
// recovering a transaction whose initiate-pay response was lost.
export function paymentLinkFor(transId: string): string {
	const baseUrl = (process.env.FAPSHI_PAYMENT_LINK_BASE_URL ?? "https://pay.fapshi.com").replace(
		/\/$/,
		"",
	);

	return `${baseUrl}/${encodeURIComponent(transId)}`;
}

// Creates a Fapshi payment link, or a local successful payment in mock mode.
export async function initiatePayment(
	input: InitiatePaymentInput,
): Promise<InitiatePaymentOutcome> {
	// Mock mode is only for local development and automated tests.
	if (getPaymentMode() === "mock") {
		return {
			ok: true,
			result: {
				provider: "MOCK",
				providerRef: `MOCK-${randomUUID()}`,
				paymentLink: null,
				state: "SUCCEEDED",
				expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
			},
		};
	}

	try {
		const { response, body } = await fapshiFetch("/initiate-pay", {
			method: "POST",
			body: JSON.stringify({
				amount: input.amountFcfa,
				email: input.email ?? undefined,
				redirectUrl: process.env.FAPSHI_REDIRECT_URL || undefined,
				userId: input.customerId,
				externalId: input.externalId,
				message: input.message ?? `Resto payment ${input.externalId}`,
			}),
		});

		if (!response.ok) {
			const message = responseMessage(body) ?? `HTTP ${response.status}`;

			// A 429 or a 5xx can happen before or after Fapshi created the
			// transaction, so the caller must look it up before retrying.
			const uncertain = response.status === 429 || response.status >= 500;

			return {
				ok: false,
				uncertain,
				message: `Fapshi refused the payment: ${message}`,
			};
		}

		const transId = isRecord(body) && typeof body.transId === "string" ? body.transId : "";
		const link = isRecord(body) && typeof body.link === "string" ? body.link : "";

		if (!transId || !link) {
			// The request may still have created a transaction.
			return {
				ok: false,
				uncertain: true,
				message: "Fapshi did not return a payment link.",
			};
		}

		return {
			ok: true,
			result: {
				provider: "FAPSHI",
				providerRef: transId,
				paymentLink: link,
				state: "PENDING",
				expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
			},
		};
	} catch (error) {
		// A timeout or network error is uncertain: Fapshi may have created the
		// transaction even though we never received the response.
		return {
			ok: false,
			uncertain: true,
			message:
				error instanceof Error
					? `Could not reach Fapshi: ${error.message}`
					: "Could not reach Fapshi.",
		};
	}
}

// Reads the current state of a Fapshi transaction.
// Prefer the webhook, but use this when a webhook was missed or during testing.
export async function getPaymentStatus(transId: string): Promise<StatusResult> {
	try {
		const { response, body } = await fapshiFetch(
			`/payment-status/${encodeURIComponent(transId)}`,
			{ method: "GET" },
		);

		if (!response.ok) {
			return {
				ok: false,
				status: response.status,
				message:
					responseMessage(body) ?? "Fapshi could not return that transaction.",
			};
		}

		const status = isRecord(body) ? body.status : undefined;

		if (
			status !== "CREATED" &&
			status !== "PENDING" &&
			status !== "SUCCESSFUL" &&
			status !== "FAILED" &&
			status !== "EXPIRED"
		) {
			return { ok: false, status: 502, message: "Fapshi returned an unknown status." };
		}

		return {
			ok: true,
			status,
			transaction: isRecord(body) ? body : {},
		};
	} catch (error) {
		return {
			ok: false,
			status: 502,
			message:
				error instanceof Error
					? `Could not reach Fapshi: ${error.message}`
					: "Could not reach Fapshi.",
		};
	}
}

// Lists every transaction for one of our customer ids. This is the Fapshi
// recommended recovery call when an initiate-pay response is lost.
export async function getTransactionsByUser(userId: string): Promise<UserTransactionsResult> {
	if (getPaymentMode() === "mock") {
		return { ok: true, transactions: [] };
	}

	try {
		const { response, body } = await fapshiFetch(
			`/transaction/${encodeURIComponent(userId)}`,
			{ method: "GET" },
		);

		if (!response.ok) {
			return {
				ok: false,
				status: response.status,
				message:
					responseMessage(body) ?? "Fapshi could not return that customer's transactions.",
			};
		}

		if (!Array.isArray(body)) {
			return {
				ok: false,
				status: 502,
				message: "Fapshi returned an unexpected transaction list.",
			};
		}

		return {
			ok: true,
			transactions: body.filter(isRecord),
		};
	} catch (error) {
		return {
			ok: false,
			status: 502,
			message:
				error instanceof Error
					? `Could not reach Fapshi: ${error.message}`
					: "Could not reach Fapshi.",
		};
	}
}

// Finds the transaction we sent for a checkout by its externalId. This is how a
// retry discovers a transaction that was created before the first response was lost.
export async function findTransactionByExternalId(
	userId: string,
	externalId: string,
): Promise<TransactionLookupResult> {
	const result = await getTransactionsByUser(userId);

	if (!result.ok) {
		return result;
	}

	const transaction =
		result.transactions.find((item) => item.externalId === externalId) ?? null;

	return { ok: true, transaction };
}

// Cancels an unused payment link. A link that is already expired counts as done.
export async function expirePayment(transId: string): Promise<boolean> {
	if (getPaymentMode() === "mock") {
		return true;
	}

	try {
		const { response, body } = await fapshiFetch("/expire-pay", {
			method: "POST",
			body: JSON.stringify({ transId }),
		});

		if (response.ok) {
			return true;
		}

		// Fapshi returns 400 when the link was already expired.
		if (response.status === 400 && responseMessage(body) === "Link already expired") {
			return true;
		}

		return false;
	} catch (error) {
		console.error("Fapshi expire failed:", error);
		return false;
	}
}

// Fapshi sends a static shared secret in x-wh-secret, not an HMAC signature.
export function verifyWebhookSecret(headerValue: string | undefined): boolean {
	const secret = process.env.FAPSHI_WEBHOOK_SECRET;

	if (!secret || !headerValue) {
		return false;
	}

	const expected = Buffer.from(secret);
	const received = Buffer.from(headerValue);

	if (expected.length !== received.length) {
		return false;
	}

	return timingSafeEqual(expected, received);
}

// Maps a Fapshi status to the PaymentState used by this API.
export function mapFapshiState(
	status: FapshiStatus,
): "PENDING" | "SUCCEEDED" | "FAILED" | "EXPIRED" | "UNKNOWN" {
	if (status === "SUCCESSFUL") {
		return "SUCCEEDED";
	}

	if (status === "FAILED") {
		return "FAILED";
	}

	if (status === "EXPIRED") {
		return "EXPIRED";
	}

	if (status === "CREATED" || status === "PENDING") {
		return "PENDING";
	}

	return "UNKNOWN";
}
