// OpenAPI description for the auth, admin and customer APIs, served by Swagger UI at /docs.
// The response shapes below match the controllers, services and repositories in src/.
export const openapi = {
	openapi: "3.0.3",
	info: {
		title: "Resto Backend API",
		version: "1.0.0",
		description: [
			"REST API for the Resto multi-restaurant app in Cameroon.",
			"",
			"### Authentication",
			"- Send the short-lived access token on every protected call: `Authorization: Bearer <accessToken>` (15 minutes).",
			"- Login, registration and the admin MFA endpoints also set an HttpOnly `refreshToken` cookie. The browser must send it with `credentials: \"include\"` (fetch) or `withCredentials: true` (axios). The refresh token is never returned in a JSON body.",
			"- `POST /api/auth/refresh` rotates the cookie and returns a new access token. `POST /api/auth/logout` revokes it and clears the cookie.",
			"- Refresh lifetime is 30 days for customers, merchants and riders, and 8 hours for admins.",
			"",
			"### Admin two-factor flow",
			"- An admin login never returns a session. It returns `{ mfaRequired: true, mfaSetupRequired, mfaToken }`.",
			"- If `mfaSetupRequired` is true, call `POST /api/auth/admin/mfa/setup` with the `mfaToken`, add the returned secret to an authenticator app, then call `POST /api/auth/admin/mfa/enable` with a code. That response contains the session, access token and eight one-time recovery codes.",
			"- Otherwise call `POST /api/auth/admin/mfa/verify` with a TOTP code or a recovery code.",
			"- Refunds, wallet adjustments and permanent bans need a stepped-up token from `POST /api/auth/admin/step-up`. The step-up is valid for 5 minutes.",
			"",
			"### Idempotency",
			"- Application decisions, moderation actions, refunds, reassignments and wallet adjustments require an `Idempotency-Key` header. Customer checkout, order cancellation and support ticket creation need one too.",
			"- Repeating the same key with the same body replays the first 2xx response for 24 hours. Reusing a key with a different body returns 409.",
			"- Keep one key for one checkout attempt. Checkout turns the key into a stable Fapshi `externalId`, stores it before calling Fapshi, and reuses the same transaction on every retry.",
			"",
			"### Online payments",
			"- Checkout is online-only and uses Fapshi, a Cameroonian mobile money gateway.",
			"- With `PAYMENT_MODE=fapshi`, `POST /api/checkout` returns a hosted `paymentLink`. Redirect the customer there to pay.",
			"- With `PAYMENT_MODE=mock`, the payment is marked successful immediately and `paymentLink` is null. Mock mode is for local testing only; production defaults to Fapshi.",
			"- Fapshi has no idempotency keys and does not enforce `externalId` uniqueness. Resto prevents duplicates itself: it saves the `externalId` first, reuses the stored transaction on retries, and looks the transaction up by `userId` + `externalId` when Fapshi's response is lost.",
			"- A 502 during checkout can be retried with the same `Idempotency-Key`. Resto checks Fapshi before creating another transaction. Starting a new checkout with a new key while an order is unpaid returns 409.",
			"- Fapshi calls `POST /api/webhooks/fapshi/payment` when a payment succeeds, fails or expires. If a webhook is missed, `POST /api/payments/{id}/verify` re-checks the transaction.",
			"",
			"### Conventions",
			"- Money is an integer number of FCFA.",
			"- Errors are always `{ \"message\": \"...\" }` with an explicit status code.",
			"- Rate-limited routes return 429 when the limit is reached.",
		].join("\n"),
	},
	servers: [{ url: "http://localhost:5000" }],
	tags: [
		{ name: "Auth", description: "Registration, login, sessions and admin MFA" },
		{ name: "Admin", description: "Administration endpoints; every route needs an admin access token" },
		{ name: "Catalogue", description: "Public restaurant discovery, menus, reviews and policies" },
		{ name: "Customer", description: "Signed-in customer profile, addresses, favourites and notifications" },
		{ name: "Cart", description: "The single-restaurant shopping cart" },
		{ name: "Orders", description: "Checkout, order tracking, history, cancellation and reviews" },
		{ name: "Payments", description: "Online payment history, receipts and verification" },
		{ name: "Support", description: "Support tickets and contact details" },
		{ name: "Webhooks", description: "Payment provider callbacks; authenticated by a shared secret, not a bearer token" },
	],
	// Every operation is protected unless it overrides this with security: [].
	security: [{ bearerAuth: [] }],
	components: {
		parameters: {
			Page: {
				name: "page",
				in: "query",
				schema: { type: "integer", minimum: 1, default: 1 },
				description: "One-based page number.",
			},
			Limit: {
				name: "limit",
				in: "query",
				schema: { type: "integer", minimum: 1, maximum: 100, default: 20 },
				description: "Rows per page (maximum 100).",
			},
			Id: {
				name: "id",
				in: "path",
				required: true,
				schema: { type: "string", format: "uuid" },
				description: "Resource UUID.",
			},
			ApplicationType: {
				name: "type",
				in: "path",
				required: true,
				schema: { type: "string", enum: ["merchant", "rider"] },
				description: "Which application queue the id belongs to.",
			},
			IdempotencyKey: {
				name: "Idempotency-Key",
				in: "header",
				required: true,
				schema: { type: "string", maxLength: 200 },
				description:
					"A unique value per action (a UUID is a good choice). A retry with the same key and body replays the first 2xx response for 24 hours. The same key with a different body returns 409.",
			},
			DeviceId: {
				name: "X-Device-Id",
				in: "header",
				required: false,
				schema: { type: "string", maxLength: 200 },
				description:
					"Optional client-generated device identifier. It is stored on the refresh token so sessions can be told apart.",
			},
		},
		securitySchemes: {
			bearerAuth: {
				type: "http",
				scheme: "bearer",
				bearerFormat: "JWT",
				description:
					"Access token from login, register, refresh, MFA verify/enable or step-up. Send it as `Authorization: Bearer <token>`.",
			},
			refreshCookie: {
				type: "apiKey",
				in: "cookie",
				name: "refreshToken",
				description:
					"HttpOnly, SameSite=Lax cookie set by login and registration. Send requests with credentials so the browser includes it.",
			},
		},
		responses: {
			BadRequest: {
				description: "Validation failed or the request cannot be applied.",
				content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
			},
			Unauthorized: {
				description: "The access token is missing, invalid or expired, or the refresh cookie is missing.",
				content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
			},
			Forbidden: {
				description: "The signed-in account may not use this route.",
				content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
			},
			NotFound: {
				description: "The requested record does not exist.",
				content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
			},
			Conflict: {
				description: "The request conflicts with the current state.",
				content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
			},
			TooManyRequests: {
				description: "Rate limit or resend cooldown reached. Try again later.",
				content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
			},
			ServerError: {
				description: "Unexpected server error.",
				content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
			},
		},
		schemas: {
			ErrorResponse: {
				type: "object",
				required: ["message"],
				properties: { message: { type: "string", example: "That account does not exist." } },
			},
			MessageResponse: {
				type: "object",
				required: ["message"],
				properties: { message: { type: "string" } },
			},
			User: {
				type: "object",
				description: "Public account shape. The password hash is never returned.",
				required: ["id", "type", "status", "fullName", "locale", "createdAt", "updatedAt"],
				properties: {
					id: { type: "string", format: "uuid" },
					type: { type: "string", enum: ["CUSTOMER", "MERCHANT", "RIDER", "ADMIN"] },
					status: { type: "string", enum: ["ACTIVE", "SUSPENDED", "BANNED", "DELETED"] },
					adminRole: {
						type: "string",
						nullable: true,
						enum: ["SUPER_ADMIN", "VERIFIER", "SUPPORT", "FINANCE", "ANALYST"],
					},
					email: { type: "string", format: "email", nullable: true },
					emailVerifiedAt: { type: "string", format: "date-time", nullable: true },
					phone: { type: "string", nullable: true, example: "+237671234567" },
					phoneVerifiedAt: { type: "string", format: "date-time", nullable: true },
					failedAttempts: { type: "integer" },
					lockedUntil: { type: "string", format: "date-time", nullable: true },
					fullName: { type: "string", example: "Aïcha Mbah" },
					locale: { type: "string", enum: ["en", "fr"] },
					createdAt: { type: "string", format: "date-time" },
					updatedAt: { type: "string", format: "date-time" },
					deletedAt: { type: "string", format: "date-time", nullable: true },
				},
			},
			AdminPublicUser: {
				type: "object",
				description: "Account shape used by admin user and admin staff endpoints.",
				required: ["id", "type", "status", "fullName", "locale", "createdAt", "updatedAt"],
				properties: {
					id: { type: "string", format: "uuid" },
					type: { type: "string", enum: ["CUSTOMER", "MERCHANT", "RIDER", "ADMIN"] },
					status: { type: "string", enum: ["ACTIVE", "SUSPENDED", "BANNED", "DELETED"] },
					adminRole: {
						type: "string",
						nullable: true,
						enum: ["SUPER_ADMIN", "VERIFIER", "SUPPORT", "FINANCE", "ANALYST"],
					},
					email: { type: "string", format: "email", nullable: true },
					phone: { type: "string", nullable: true },
					fullName: { type: "string" },
					locale: { type: "string", enum: ["en", "fr"] },
					emailVerifiedAt: { type: "string", format: "date-time", nullable: true },
					phoneVerifiedAt: { type: "string", format: "date-time", nullable: true },
					lockedUntil: { type: "string", format: "date-time", nullable: true },
					createdAt: { type: "string", format: "date-time" },
					updatedAt: { type: "string", format: "date-time" },
				},
			},
			AdminUserDetail: {
				allOf: [
					{ $ref: "#/components/schemas/AdminPublicUser" },
					{
						type: "object",
						properties: {
							failedAttempts: { type: "integer" },
							wallet: {
								type: "object",
								nullable: true,
								properties: {
									id: { type: "string", format: "uuid" },
									balanceFcfa: { type: "integer" },
								},
							},
							_count: {
								type: "object",
								properties: {
									customerOrders: { type: "integer" },
									riderOrders: { type: "integer" },
									restaurants: { type: "integer" },
								},
							},
						},
					},
				],
			},
			AdminListItem: {
				type: "object",
				properties: {
					id: { type: "string", format: "uuid" },
					email: { type: "string", format: "email", nullable: true },
					fullName: { type: "string" },
					adminRole: {
						type: "string",
						nullable: true,
						enum: ["SUPER_ADMIN", "VERIFIER", "SUPPORT", "FINANCE", "ANALYST"],
					},
					status: { type: "string", enum: ["ACTIVE", "SUSPENDED", "BANNED", "DELETED"] },
					createdAt: { type: "string", format: "date-time" },
					adminMfa: {
						type: "object",
						nullable: true,
						properties: { enabledAt: { type: "string", format: "date-time", nullable: true } },
					},
				},
			},
			SessionResponse: {
				type: "object",
				required: ["user", "accessToken"],
				properties: {
					user: { $ref: "#/components/schemas/User" },
					accessToken: { type: "string", description: "JWT valid for 15 minutes." },
				},
			},
			MfaChallenge: {
				type: "object",
				required: ["mfaRequired", "mfaSetupRequired", "mfaToken"],
				properties: {
					mfaRequired: { type: "boolean", example: true },
					mfaSetupRequired: {
						type: "boolean",
						description: "True when the admin must call /admin/mfa/setup and /admin/mfa/enable first.",
					},
					mfaToken: {
						type: "string",
						description: "Five-minute token accepted only by the admin MFA endpoints.",
					},
				},
			},
			MfaEnableResponse: {
				allOf: [
					{ $ref: "#/components/schemas/SessionResponse" },
					{
						type: "object",
						required: ["recoveryCodes"],
						properties: {
							recoveryCodes: {
								type: "array",
								description: "Eight one-time codes. Show them once; only hashes are stored.",
								items: { type: "string", example: "A1B2C-3D4E5" },
							},
						},
					},
				],
			},
			AccessTokenResponse: {
				type: "object",
				required: ["accessToken"],
				properties: { accessToken: { type: "string" } },
			},
			RegisterBody: {
				type: "object",
				required: ["fullName", "email", "password", "type", "acceptedTerms"],
				properties: {
					fullName: { type: "string", example: "Jean-Paul Nkeng" },
					email: { type: "string", format: "email", example: "jean@example.com" },
					password: { type: "string", minLength: 8, example: "Password123!" },
					type: { type: "string", enum: ["CUSTOMER", "MERCHANT"] },
					locale: { type: "string", enum: ["en", "fr"], default: "en" },
					acceptedTerms: { type: "boolean", example: true },
				},
			},
			RiderRegisterBody: {
				type: "object",
				required: ["fullName", "phone", "code", "password", "acceptedTerms"],
				properties: {
					fullName: { type: "string", example: "Aïcha Mbah" },
					phone: { type: "string", pattern: "^\\+2376\\d{8}$", example: "+237671234567" },
					code: { type: "string", pattern: "^\\d{6}$", example: "123456" },
					password: { type: "string", minLength: 8, example: "Password123!" },
					email: { type: "string", format: "email", example: "aicha@example.com" },
					locale: { type: "string", enum: ["en", "fr"], default: "en" },
					acceptedTerms: { type: "boolean", example: true },
				},
			},
			LoginBody: {
				type: "object",
				required: ["password"],
				description: "Send either email or phone, plus the password.",
				properties: {
					email: { type: "string", format: "email", example: "jean@example.com" },
					phone: { type: "string", pattern: "^\\+2376\\d{8}$", example: "+237671234567" },
					password: { type: "string", example: "Password123!" },
				},
			},
			OtpRequestBody: {
				type: "object",
				required: ["phone"],
				properties: {
					phone: { type: "string", pattern: "^\\+2376\\d{8}$", example: "+237671234567" },
				},
			},
			ForgotPasswordBody: {
				type: "object",
				required: ["email"],
				properties: { email: { type: "string", format: "email" } },
			},
			ResetPasswordBody: {
				type: "object",
				required: ["token", "newPassword"],
				properties: {
					token: { type: "string", minLength: 20 },
					newPassword: { type: "string", minLength: 8 },
				},
			},
			PhoneChangeVerifyBody: {
				type: "object",
				required: ["phone", "code"],
				properties: {
					phone: { type: "string", pattern: "^\\+2376\\d{8}$", example: "+237671234567" },
					code: { type: "string", pattern: "^\\d{6}$", example: "123456" },
				},
			},
			MfaTokenBody: {
				type: "object",
				required: ["mfaToken"],
				properties: { mfaToken: { type: "string", minLength: 20 } },
			},
			MfaCodeBody: {
				type: "object",
				required: ["mfaToken", "code"],
				properties: {
					mfaToken: { type: "string", minLength: 20 },
					code: { type: "string", minLength: 6, maxLength: 12, example: "123456" },
				},
			},
			MfaDisableBody: {
				type: "object",
				required: ["password", "code"],
				properties: {
					password: { type: "string" },
					code: { type: "string", minLength: 6, maxLength: 12, example: "123456" },
				},
			},
			StepUpBody: {
				type: "object",
				required: ["code"],
				properties: { code: { type: "string", minLength: 6, maxLength: 12, example: "123456" } },
			},
			StatusBody: {
				type: "object",
				required: ["status", "reason"],
				properties: {
					status: { type: "string", enum: ["ACTIVE", "SUSPENDED", "BANNED"] },
					reason: { type: "string", minLength: 3, maxLength: 500, example: "Repeated policy violations" },
				},
			},
			DecisionBody: {
				type: "object",
				required: ["decision", "note"],
				properties: {
					decision: { type: "string", enum: ["APPROVE", "REJECT"] },
					note: { type: "string", minLength: 3, maxLength: 1000, example: "Documents checked and valid" },
				},
			},
			ModerationActionBody: {
				type: "object",
				required: ["action", "note"],
				properties: {
					action: { type: "string", enum: ["FLAG", "HIDE", "RESTORE", "REMOVE"] },
					note: { type: "string", minLength: 3, maxLength: 500 },
				},
			},
			RefundBody: {
				type: "object",
				required: ["amountFcfa", "reason"],
				properties: {
					amountFcfa: { type: "integer", minimum: 1, maximum: 100000000, example: 2500 },
					reason: { type: "string", minLength: 3, maxLength: 500, example: "Order arrived cold" },
				},
			},
			ReassignBody: {
				type: "object",
				required: ["riderId", "reason"],
				properties: {
					riderId: { type: "string", format: "uuid" },
					reason: { type: "string", minLength: 3, maxLength: 500, example: "Original rider had a breakdown" },
				},
			},
			WalletAdjustBody: {
				type: "object",
				required: ["amountFcfa", "reason"],
				properties: {
					amountFcfa: {
						type: "integer",
						example: 1000,
						description:
							"Positive adds money, negative removes it. Cannot be zero or larger than 100000000 in magnitude, and the balance cannot go below zero.",
					},
					reason: { type: "string", minLength: 3, maxLength: 500 },
				},
			},
			MenuItemUpdateBody: {
				type: "object",
				description: "Send at least one field.",
				properties: {
					name: { type: "string", minLength: 2, maxLength: 120 },
					priceFcfa: { type: "integer", minimum: 0, maximum: 100000000 },
					isAvailable: { type: "boolean" },
				},
			},
			RestaurantStatusBody: {
				type: "object",
				required: ["status", "note"],
				properties: {
					status: { type: "string", enum: ["APPROVED", "SUSPENDED"] },
					note: { type: "string", minLength: 3, maxLength: 500 },
				},
			},
			SettingsBody: {
				type: "object",
				required: ["settings"],
				properties: {
					settings: {
						type: "array",
						minItems: 1,
						maxItems: 30,
						items: {
							type: "object",
							required: ["key", "value"],
							properties: {
								key: {
									type: "string",
									enum: [
										"platform_name",
										"support_phone",
										"categories",
										"delivery_fee_fcfa",
										"min_order_fcfa",
										"default_commission_percent",
										"delivery_radius_km",
									],
								},
								value: { type: "string", minLength: 1, maxLength: 500, example: "1500" },
							},
						},
					},
				},
			},
			AdminRoleBody: {
				type: "object",
				required: ["adminRole"],
				properties: {
					adminRole: {
						type: "string",
						enum: ["SUPER_ADMIN", "VERIFIER", "SUPPORT", "FINANCE", "ANALYST"],
					},
				},
			},
			CreateAdminBody: {
				type: "object",
				required: ["email", "fullName", "password", "adminRole"],
				properties: {
					email: { type: "string", format: "email" },
					fullName: { type: "string", example: "Ngono Marie" },
					password: { type: "string", minLength: 8 },
					adminRole: {
						type: "string",
						enum: ["SUPER_ADMIN", "VERIFIER", "SUPPORT", "FINANCE", "ANALYST"],
					},
				},
			},
			UserPage: {
				type: "object",
				required: ["users", "total", "page", "limit", "totalPages"],
				properties: {
					users: { type: "array", items: { $ref: "#/components/schemas/AdminPublicUser" } },
					total: { type: "integer" },
					page: { type: "integer" },
					limit: { type: "integer" },
					totalPages: { type: "integer" },
				},
			},
			AdminPage: {
				type: "object",
				required: ["admins", "total", "page", "limit", "totalPages"],
				properties: {
					admins: { type: "array", items: { $ref: "#/components/schemas/AdminListItem" } },
					total: { type: "integer" },
					page: { type: "integer" },
					limit: { type: "integer" },
					totalPages: { type: "integer" },
				},
			},
			AuditLog: {
				type: "object",
				properties: {
					id: { type: "string", format: "uuid" },
					userId: { type: "string", format: "uuid", nullable: true },
					action: { type: "string", example: "USER_STATUS_CHANGED" },
					targetType: { type: "string", nullable: true, example: "User" },
					targetId: { type: "string", nullable: true },
					details: { type: "string", nullable: true },
					ip: { type: "string", nullable: true },
					userAgent: { type: "string", nullable: true },
					createdAt: { type: "string", format: "date-time" },
					user: {
						type: "object",
						nullable: true,
						properties: {
							id: { type: "string", format: "uuid" },
							fullName: { type: "string" },
							email: { type: "string", format: "email", nullable: true },
							type: { type: "string", enum: ["CUSTOMER", "MERCHANT", "RIDER", "ADMIN"] },
							adminRole: {
								type: "string",
								nullable: true,
								enum: ["SUPER_ADMIN", "VERIFIER", "SUPPORT", "FINANCE", "ANALYST"],
							},
						},
					},
				},
			},
			AuditPage: {
				type: "object",
				required: ["logs", "total", "page", "limit", "totalPages"],
				properties: {
					logs: { type: "array", items: { $ref: "#/components/schemas/AuditLog" } },
					total: { type: "integer" },
					page: { type: "integer" },
					limit: { type: "integer" },
					totalPages: { type: "integer" },
				},
			},
			Applicant: {
				type: "object",
				properties: {
					id: { type: "string", format: "uuid" },
					fullName: { type: "string" },
					email: { type: "string", format: "email", nullable: true },
					phone: { type: "string", nullable: true },
					status: {
						type: "string",
						enum: ["ACTIVE", "SUSPENDED", "BANNED", "DELETED"],
						description: "Included on the detail endpoint.",
					},
				},
			},
			MerchantApplicationRecord: {
				type: "object",
				properties: {
					id: { type: "string", format: "uuid" },
					userId: { type: "string", format: "uuid" },
					restaurantName: { type: "string" },
					category: { type: "string" },
					phone: { type: "string" },
					address: { type: "string" },
					businessPermitUrl: { type: "string", nullable: true },
					taxIdUrl: { type: "string", nullable: true },
					status: { type: "string", enum: ["PENDING", "APPROVED", "REJECTED"] },
					decisionNote: { type: "string", nullable: true },
					reviewedById: { type: "string", format: "uuid", nullable: true },
					reviewedAt: { type: "string", format: "date-time", nullable: true },
					createdAt: { type: "string", format: "date-time" },
					updatedAt: { type: "string", format: "date-time" },
				},
			},
			MerchantApplication: {
				allOf: [
					{ $ref: "#/components/schemas/MerchantApplicationRecord" },
					{ type: "object", properties: { user: { $ref: "#/components/schemas/Applicant" } } },
				],
			},
			RiderApplicationRecord: {
				type: "object",
				properties: {
					id: { type: "string", format: "uuid" },
					userId: { type: "string", format: "uuid" },
					vehicleType: { type: "string", enum: ["MOTORCYCLE", "BICYCLE", "CAR"] },
					nationalIdUrl: { type: "string", nullable: true },
					licenceUrl: { type: "string", nullable: true },
					bikeRegistrationUrl: { type: "string", nullable: true },
					status: { type: "string", enum: ["PENDING", "APPROVED", "REJECTED"] },
					decisionNote: { type: "string", nullable: true },
					reviewedById: { type: "string", format: "uuid", nullable: true },
					reviewedAt: { type: "string", format: "date-time", nullable: true },
					createdAt: { type: "string", format: "date-time" },
					updatedAt: { type: "string", format: "date-time" },
				},
			},
			RiderApplication: {
				allOf: [
					{ $ref: "#/components/schemas/RiderApplicationRecord" },
					{ type: "object", properties: { user: { $ref: "#/components/schemas/Applicant" } } },
				],
			},
			ApplicationPage: {
				type: "object",
				required: ["type", "applications", "total", "page", "limit", "totalPages"],
				properties: {
					type: { type: "string", enum: ["merchant", "rider"] },
					applications: {
						type: "array",
						items: {
							oneOf: [
								{ $ref: "#/components/schemas/MerchantApplication" },
								{ $ref: "#/components/schemas/RiderApplication" },
							],
						},
					},
					total: { type: "integer" },
					page: { type: "integer" },
					limit: { type: "integer" },
					totalPages: { type: "integer" },
				},
			},
			ModerationMenuItem: {
				type: "object",
				properties: {
					id: { type: "string", format: "uuid" },
					name: { type: "string" },
					priceFcfa: { type: "integer" },
					isAvailable: { type: "boolean" },
					moderationStatus: { type: "string", enum: ["VISIBLE", "FLAGGED", "HIDDEN"] },
					moderationNote: { type: "string", nullable: true },
					restaurant: {
						type: "object",
						properties: {
							id: { type: "string", format: "uuid" },
							name: { type: "string" },
						},
					},
				},
			},
			ModerationRestaurant: {
				type: "object",
				properties: {
					id: { type: "string", format: "uuid" },
					name: { type: "string" },
					status: { type: "string", enum: ["PENDING", "APPROVED", "SUSPENDED"] },
					isOpen: { type: "boolean" },
				},
			},
			ModerationReport: {
				type: "object",
				properties: {
					id: { type: "string", format: "uuid" },
					targetType: { type: "string", enum: ["MENU_ITEM", "RESTAURANT"] },
					targetId: { type: "string", format: "uuid" },
					reason: { type: "string" },
					status: { type: "string", enum: ["OPEN", "RESOLVED"] },
					resolutionNote: { type: "string", nullable: true },
					resolvedById: { type: "string", format: "uuid", nullable: true },
					resolvedAt: { type: "string", format: "date-time", nullable: true },
					createdAt: { type: "string", format: "date-time" },
					target: {
						type: "object",
						nullable: true,
						description: "The reported item or restaurant. Null if it was deleted.",
						oneOf: [
							{ $ref: "#/components/schemas/ModerationMenuItem" },
							{ $ref: "#/components/schemas/ModerationRestaurant" },
						],
					},
				},
			},
			ModerationPage: {
				type: "object",
				required: ["reports", "total", "page", "limit", "totalPages"],
				properties: {
					reports: { type: "array", items: { $ref: "#/components/schemas/ModerationReport" } },
					total: { type: "integer" },
					page: { type: "integer" },
					limit: { type: "integer" },
					totalPages: { type: "integer" },
				},
			},
			Restaurant: {
				type: "object",
				properties: {
					id: { type: "string", format: "uuid" },
					ownerId: { type: "string", format: "uuid" },
					name: { type: "string" },
					category: { type: "string" },
					phone: { type: "string" },
					address: { type: "string" },
					status: { type: "string", enum: ["PENDING", "APPROVED", "SUSPENDED"] },
					isOpen: { type: "boolean" },
					commissionPercent: { type: "integer", example: 10 },
					description: { type: "string", nullable: true },
					imageUrl: { type: "string", nullable: true },
					offersDelivery: { type: "boolean" },
					offersPickup: { type: "boolean" },
					minOrderFcfa: { type: "integer", example: 1000 },
					deliveryFeeFcfa: { type: "integer", nullable: true, example: 1000 },
					deliveryRadiusKm: { type: "number", nullable: true, example: 8 },
					createdAt: { type: "string", format: "date-time" },
					updatedAt: { type: "string", format: "date-time" },
				},
			},
			RestaurantSummary: {
				allOf: [
					{ $ref: "#/components/schemas/Restaurant" },
					{
						type: "object",
						properties: {
							owner: {
								type: "object",
								properties: {
									id: { type: "string", format: "uuid" },
									fullName: { type: "string" },
									email: { type: "string", format: "email", nullable: true },
									phone: { type: "string", nullable: true },
								},
							},
							_count: {
								type: "object",
								properties: {
									menuItems: { type: "integer" },
									orders: { type: "integer" },
								},
							},
						},
					},
				],
			},
			RestaurantPage: {
				type: "object",
				required: ["restaurants", "total", "page", "limit", "totalPages"],
				properties: {
					restaurants: { type: "array", items: { $ref: "#/components/schemas/RestaurantSummary" } },
					total: { type: "integer" },
					page: { type: "integer" },
					limit: { type: "integer" },
					totalPages: { type: "integer" },
				},
			},
			MenuItem: {
				type: "object",
				properties: {
					id: { type: "string", format: "uuid" },
					restaurantId: { type: "string", format: "uuid" },
					name: { type: "string" },
					description: { type: "string", nullable: true },
					imageUrl: { type: "string", nullable: true },
					category: { type: "string", nullable: true },
					priceFcfa: { type: "integer" },
					isAvailable: { type: "boolean" },
					moderationStatus: { type: "string", enum: ["VISIBLE", "FLAGGED", "HIDDEN"] },
					moderationNote: { type: "string", nullable: true },
					createdAt: { type: "string", format: "date-time" },
					updatedAt: { type: "string", format: "date-time" },
				},
			},
			MenuItemWithRestaurant: {
				allOf: [
					{ $ref: "#/components/schemas/MenuItem" },
					{
						type: "object",
						properties: {
							restaurant: {
								type: "object",
								properties: {
									id: { type: "string", format: "uuid" },
									name: { type: "string" },
								},
							},
						},
					},
				],
			},
			RestaurantDetail: {
				allOf: [
					{ $ref: "#/components/schemas/Restaurant" },
					{
						type: "object",
						properties: {
							owner: {
								type: "object",
								properties: {
									id: { type: "string", format: "uuid" },
									fullName: { type: "string" },
									email: { type: "string", format: "email", nullable: true },
									phone: { type: "string", nullable: true },
									status: { type: "string", enum: ["ACTIVE", "SUSPENDED", "BANNED", "DELETED"] },
								},
							},
							menuItems: { type: "array", items: { $ref: "#/components/schemas/MenuItem" } },
						},
					},
				],
			},
			Order: {
				type: "object",
				properties: {
					id: { type: "string", format: "uuid" },
					reference: { type: "string" },
					customerId: { type: "string", format: "uuid" },
					restaurantId: { type: "string", format: "uuid" },
					riderId: { type: "string", format: "uuid", nullable: true },
					status: {
						type: "string",
						enum: [
							"PENDING_PAYMENT",
							"PLACED",
							"ACCEPTED",
							"PREPARING",
							"READY_FOR_PICKUP",
							"OUT_FOR_DELIVERY",
							"COMPLETED",
							"DELIVERY_FAILED",
							"CANCELLED",
							"REJECTED",
						],
					},
					fulfilmentMethod: { type: "string", enum: ["DELIVERY", "PICKUP"] },
					subtotalFcfa: { type: "integer" },
					deliveryFeeFcfa: { type: "integer" },
					serviceFeeFcfa: { type: "integer" },
					taxFcfa: { type: "integer" },
					discountFcfa: { type: "integer" },
					totalFcfa: { type: "integer" },
					paymentMethod: { type: "string", enum: ["ONLINE", "COD"] },
					customerNote: { type: "string", nullable: true },
					addressSnapshot: { type: "string", nullable: true },
					cancellationReason: { type: "string", nullable: true },
					version: { type: "integer" },
					placedAt: { type: "string", format: "date-time" },
					completedAt: { type: "string", format: "date-time", nullable: true },
					cancelledAt: { type: "string", format: "date-time", nullable: true },
					updatedAt: { type: "string", format: "date-time" },
				},
			},
			OrderEvent: {
				type: "object",
				properties: {
					id: { type: "string", format: "uuid" },
					orderId: { type: "string", format: "uuid" },
					version: { type: "integer" },
					status: { type: "string", enum: ["PENDING_PAYMENT", "PLACED", "ACCEPTED", "PREPARING", "READY_FOR_PICKUP", "OUT_FOR_DELIVERY", "COMPLETED", "DELIVERY_FAILED", "CANCELLED", "REJECTED"] },
					note: { type: "string", nullable: true },
					createdById: { type: "string", format: "uuid", nullable: true },
					createdAt: { type: "string", format: "date-time" },
					createdBy: {
						type: "object",
						nullable: true,
						properties: {
							id: { type: "string", format: "uuid" },
							fullName: { type: "string" },
							type: { type: "string", enum: ["CUSTOMER", "MERCHANT", "RIDER", "ADMIN"] },
						},
					},
				},
			},
			Refund: {
				type: "object",
				properties: {
					id: { type: "string", format: "uuid" },
					paymentId: { type: "string", format: "uuid" },
					orderId: { type: "string", format: "uuid" },
					amountFcfa: { type: "integer" },
					reason: { type: "string" },
					adminId: { type: "string", format: "uuid" },
					createdAt: { type: "string", format: "date-time" },
				},
			},
			RefundWithAdmin: {
				allOf: [
					{ $ref: "#/components/schemas/Refund" },
					{
						type: "object",
						properties: {
							admin: {
								type: "object",
								properties: {
									id: { type: "string", format: "uuid" },
									fullName: { type: "string" },
								},
							},
						},
					},
				],
			},
			Payment: {
				type: "object",
				properties: {
					id: { type: "string", format: "uuid" },
					orderId: { type: "string", format: "uuid" },
					state: { type: "string", enum: ["PENDING", "SUCCEEDED", "FAILED", "EXPIRED", "UNKNOWN", "REFUNDED"] },
					amountFcfa: { type: "integer" },
					provider: { type: "string", nullable: true },
					providerRef: {
						type: "string",
						nullable: true,
						description: "Fapshi transaction id. Use it with GET /payment-status/{transId}.",
					},
					externalId: {
						type: "string",
						nullable: true,
						description: "Stable id Resto sends to Fapshi for reconciliation. It is not a secret.",
					},
					paymentLink: { type: "string", nullable: true },
					expiresAt: { type: "string", format: "date-time", nullable: true },
					failureReason: { type: "string", nullable: true },
					createdAt: { type: "string", format: "date-time" },
					updatedAt: { type: "string", format: "date-time" },
				},
			},
			PaymentWithRefunds: {
				allOf: [
					{ $ref: "#/components/schemas/Payment" },
					{
						type: "object",
						properties: {
							refunds: { type: "array", items: { $ref: "#/components/schemas/RefundWithAdmin" } },
						},
					},
				],
			},
			UnknownPayment: {
				allOf: [
					{ $ref: "#/components/schemas/Payment" },
					{
						type: "object",
						properties: {
							order: {
								type: "object",
								properties: {
									reference: { type: "string" },
									totalFcfa: { type: "integer" },
									status: { type: "string", enum: ["PENDING_PAYMENT", "PLACED", "ACCEPTED", "PREPARING", "READY_FOR_PICKUP", "OUT_FOR_DELIVERY", "COMPLETED", "DELIVERY_FAILED", "CANCELLED", "REJECTED"] },
								},
							},
						},
					},
				],
			},
			OrderTimeline: {
				allOf: [
					{ $ref: "#/components/schemas/Order" },
					{
						type: "object",
						properties: {
							customer: {
								type: "object",
								properties: {
									id: { type: "string", format: "uuid" },
									fullName: { type: "string" },
									email: { type: "string", format: "email", nullable: true },
									phone: { type: "string", nullable: true },
								},
							},
							restaurant: {
								type: "object",
								properties: {
									id: { type: "string", format: "uuid" },
									name: { type: "string" },
									phone: { type: "string" },
									address: { type: "string" },
								},
							},
							rider: {
								type: "object",
								nullable: true,
								properties: {
									id: { type: "string", format: "uuid" },
									fullName: { type: "string" },
									phone: { type: "string", nullable: true },
									riderProfile: {
										type: "object",
										nullable: true,
										properties: {
											vehicleType: { type: "string", enum: ["MOTORCYCLE", "BICYCLE", "CAR"] },
											verificationStatus: { type: "string", enum: ["PENDING", "APPROVED", "REJECTED"] },
											lastLat: { type: "number", nullable: true },
											lastLng: { type: "number", nullable: true },
											lastSeenAt: { type: "string", format: "date-time", nullable: true },
										},
									},
								},
							},
							events: { type: "array", items: { $ref: "#/components/schemas/OrderEvent" } },
							payment: {
								nullable: true,
								allOf: [{ $ref: "#/components/schemas/PaymentWithRefunds" }],
							},
						},
					},
				],
			},
			Wallet: {
				type: "object",
				properties: {
					id: { type: "string", format: "uuid" },
					userId: { type: "string", format: "uuid" },
					balanceFcfa: { type: "integer" },
					updatedAt: { type: "string", format: "date-time" },
				},
			},
			WalletLedgerEntry: {
				type: "object",
				properties: {
					id: { type: "string", format: "uuid" },
					walletId: { type: "string", format: "uuid" },
					amountFcfa: { type: "integer" },
					reason: { type: "string" },
					reference: { type: "string", nullable: true },
					createdById: { type: "string", format: "uuid", nullable: true },
					createdAt: { type: "string", format: "date-time" },
					createdBy: {
						type: "object",
						nullable: true,
						properties: {
							id: { type: "string", format: "uuid" },
							fullName: { type: "string" },
						},
					},
				},
			},
			WalletDetail: {
				allOf: [
					{ $ref: "#/components/schemas/Wallet" },
					{
						type: "object",
						properties: {
							user: {
								type: "object",
								properties: {
									id: { type: "string", format: "uuid" },
									fullName: { type: "string" },
									email: { type: "string", format: "email", nullable: true },
									phone: { type: "string", nullable: true },
									type: { type: "string", enum: ["CUSTOMER", "MERCHANT", "RIDER", "ADMIN"] },
								},
							},
							entries: { type: "array", items: { $ref: "#/components/schemas/WalletLedgerEntry" } },
						},
					},
				],
			},
			Analytics: {
				type: "object",
				properties: {
					range: {
						type: "object",
						properties: {
							from: { type: "string", format: "date-time" },
							to: { type: "string", format: "date-time" },
						},
					},
					activeOrders: { type: "integer" },
					dailyActiveUsers: { type: "integer" },
					gmvFcfa: { type: "integer" },
					commissionEarnedFcfa: { type: "integer" },
					averageDeliveryMinutes: { type: "number" },
					ordersByStatus: {
						type: "object",
						additionalProperties: { type: "integer" },
						example: { PLACED: 3, COMPLETED: 12 },
					},
					daily: {
						type: "array",
						items: {
							type: "object",
							properties: {
								date: { type: "string", example: "2026-11-26" },
								orders: { type: "integer" },
								gmvFcfa: { type: "integer" },
								activeUsers: { type: "integer" },
							},
						},
					},
				},
			},
			Reconciliation: {
				type: "object",
				properties: {
					paymentsByState: {
						type: "object",
						additionalProperties: {
							type: "object",
							properties: {
								count: { type: "integer" },
								amountFcfa: { type: "integer" },
							},
						},
					},
					refunds: {
						type: "object",
						properties: {
							count: { type: "integer" },
							amountFcfa: { type: "integer" },
						},
					},
					completedOrdersFcfa: { type: "integer" },
					platformCommissionFcfa: { type: "integer" },
					merchantPayableFcfa: { type: "integer" },
					deliveryPayoutsFcfa: { type: "integer" },
					unknownPayments: { type: "array", items: { $ref: "#/components/schemas/UnknownPayment" } },
				},
			},
			PlatformSetting: {
				type: "object",
				properties: {
					key: { type: "string" },
					value: { type: "string" },
					updatedById: { type: "string", format: "uuid", nullable: true },
					updatedAt: { type: "string", format: "date-time" },
				},
			},
			SettingsResponse: {
				type: "object",
				required: ["settings"],
				properties: {
					settings: { type: "array", items: { $ref: "#/components/schemas/PlatformSetting" } },
				},
			},
			UpdateSettingsResponse: {
				type: "object",
				properties: {
					message: { type: "string" },
					settings: { type: "array", items: { $ref: "#/components/schemas/PlatformSetting" } },
				},
			},
			MeResponse: {
				type: "object",
				required: ["user"],
				properties: { user: { $ref: "#/components/schemas/User" } },
			},
			MfaSetupResponse: {
				type: "object",
				required: ["secret", "otpauthUri", "message"],
				properties: {
					secret: { type: "string", description: "Base32 TOTP secret." },
					otpauthUri: { type: "string", description: "otpauth:// URI for the authenticator app." },
					message: { type: "string" },
				},
			},
			UserDetailResponse: {
				type: "object",
				required: ["user"],
				properties: { user: { $ref: "#/components/schemas/AdminUserDetail" } },
			},
			ApplicationDetailResponse: {
				type: "object",
				required: ["application"],
				properties: {
					application: {
						oneOf: [
							{ $ref: "#/components/schemas/MerchantApplication" },
							{ $ref: "#/components/schemas/RiderApplication" },
						],
					},
				},
			},
			RestaurantDetailResponse: {
				type: "object",
				required: ["restaurant"],
				properties: { restaurant: { $ref: "#/components/schemas/RestaurantDetail" } },
			},
			OrderTimelineResponse: {
				type: "object",
				required: ["order"],
				properties: { order: { $ref: "#/components/schemas/OrderTimeline" } },
			},
			WalletDetailResponse: {
				type: "object",
				required: ["wallet"],
				properties: { wallet: { $ref: "#/components/schemas/WalletDetail" } },
			},
			AdminUserStatusResponse: {
				type: "object",
				properties: {
					message: { type: "string" },
					user: { $ref: "#/components/schemas/AdminPublicUser" },
				},
			},
			CredentialResetResponse: {
				type: "object",
				properties: {
					message: { type: "string" },
					temporaryPassword: { type: "string", description: "Shown once; share it securely." },
				},
			},
			CreateAdminResponse: {
				type: "object",
				properties: {
					message: { type: "string" },
					user: { $ref: "#/components/schemas/AdminPublicUser" },
				},
			},
			AdminRoleResponse: {
				type: "object",
				properties: {
					message: { type: "string" },
					user: { $ref: "#/components/schemas/AdminPublicUser" },
				},
			},
			DecisionResponse: {
				type: "object",
				properties: {
					message: { type: "string" },
					application: {
						oneOf: [
							{ $ref: "#/components/schemas/MerchantApplicationRecord" },
							{ $ref: "#/components/schemas/RiderApplicationRecord" },
						],
					},
				},
			},
			ModerationActionResponse: {
				type: "object",
				properties: {
					message: { type: "string" },
					report: { $ref: "#/components/schemas/ModerationReport" },
				},
			},
			RestaurantStatusResponse: {
				type: "object",
				properties: {
					message: { type: "string" },
					restaurant: { $ref: "#/components/schemas/Restaurant" },
				},
			},
			MenuItemUpdateResponse: {
				type: "object",
				properties: {
					message: { type: "string" },
					menuItem: { $ref: "#/components/schemas/MenuItemWithRestaurant" },
				},
			},
			RefundResponse: {
				type: "object",
				properties: {
					message: { type: "string" },
					refund: { $ref: "#/components/schemas/Refund" },
				},
			},
			ReassignResponse: {
				type: "object",
				properties: {
					message: { type: "string" },
					order: { $ref: "#/components/schemas/Order" },
				},
			},
			WalletAdjustResponse: {
				type: "object",
				properties: {
					message: { type: "string" },
					wallet: { $ref: "#/components/schemas/Wallet" },
				},
			},

			// ---------- customer catalogue ----------

			MenuItemOption: {
				type: "object",
				properties: {
					id: { type: "string", format: "uuid" },
					groupId: { type: "string", format: "uuid" },
					name: { type: "string", example: "Large" },
					priceDeltaFcfa: { type: "integer", example: 500 },
					isAvailable: { type: "boolean" },
					createdAt: { type: "string", format: "date-time" },
				},
			},
			MenuItemOptionGroup: {
				type: "object",
				properties: {
					id: { type: "string", format: "uuid" },
					menuItemId: { type: "string", format: "uuid" },
					name: { type: "string", example: "Portion" },
					required: { type: "boolean" },
					minSelect: { type: "integer", example: 1 },
					maxSelect: { type: "integer", example: 1 },
					options: { type: "array", items: { $ref: "#/components/schemas/MenuItemOption" } },
				},
			},
			CustomerMenuItem: {
				type: "object",
				description: "A visible menu item as shown to customers.",
				properties: {
					id: { type: "string", format: "uuid" },
					restaurantId: { type: "string", format: "uuid" },
					name: { type: "string" },
					description: { type: "string", nullable: true },
					imageUrl: { type: "string", nullable: true },
					category: { type: "string", nullable: true },
					priceFcfa: { type: "integer", example: 2500 },
					isAvailable: { type: "boolean" },
					moderationStatus: { type: "string", enum: ["VISIBLE", "FLAGGED", "HIDDEN"] },
					optionGroups: {
						type: "array",
						items: { $ref: "#/components/schemas/MenuItemOptionGroup" },
					},
				},
			},
			CustomerRestaurant: {
				type: "object",
				description: "Approved restaurant shown in discovery and detail screens.",
				properties: {
					id: { type: "string", format: "uuid" },
					name: { type: "string" },
					category: { type: "string" },
					description: { type: "string", nullable: true },
					imageUrl: { type: "string", nullable: true },
					address: { type: "string" },
					isOpen: { type: "boolean" },
					offersDelivery: { type: "boolean" },
					offersPickup: { type: "boolean" },
					minOrderFcfa: { type: "integer" },
					deliveryFeeFcfa: { type: "integer", nullable: true },
					deliveryRadiusKm: { type: "number", nullable: true },
					rating: { type: "number", nullable: true, example: 4.5 },
					_count: {
						type: "object",
						properties: {
							menuItems: { type: "integer" },
							reviews: { type: "integer" },
						},
					},
				},
			},
			CustomerRestaurantDetail: {
				allOf: [
					{ $ref: "#/components/schemas/CustomerRestaurant" },
					{
						type: "object",
						properties: {
							menuItems: {
								type: "array",
								items: { $ref: "#/components/schemas/CustomerMenuItem" },
							},
						},
					},
				],
			},
			CartRestaurant: {
				type: "object",
				description: "Restaurant summary embedded in a cart.",
				properties: {
					id: { type: "string", format: "uuid" },
					name: { type: "string" },
					status: { type: "string", enum: ["PENDING", "APPROVED", "SUSPENDED"] },
					isOpen: { type: "boolean" },
					address: { type: "string" },
					offersDelivery: { type: "boolean" },
					offersPickup: { type: "boolean" },
					minOrderFcfa: { type: "integer" },
					deliveryFeeFcfa: { type: "integer", nullable: true },
					isAcceptingOrders: { type: "boolean" },
				},
			},
			MenuItemRestaurant: {
				type: "object",
				description: "Restaurant summary embedded in a menu item detail.",
				properties: {
					id: { type: "string", format: "uuid" },
					name: { type: "string" },
					status: { type: "string", enum: ["PENDING", "APPROVED", "SUSPENDED"] },
					isOpen: { type: "boolean" },
					address: { type: "string" },
					offersDelivery: { type: "boolean" },
					offersPickup: { type: "boolean" },
					minOrderFcfa: { type: "integer" },
					deliveryFeeFcfa: { type: "integer", nullable: true },
				},
			},
			RestaurantListResponse: {
				type: "object",
				required: ["restaurants", "total", "page", "limit", "totalPages"],
				properties: {
					restaurants: {
						type: "array",
						items: { $ref: "#/components/schemas/CustomerRestaurant" },
					},
					total: { type: "integer" },
					page: { type: "integer" },
					limit: { type: "integer" },
					totalPages: { type: "integer" },
				},
			},
			CustomerRestaurantDetailResponse: {
				type: "object",
				required: ["restaurant"],
				properties: {
					restaurant: { $ref: "#/components/schemas/CustomerRestaurantDetail" },
				},
			},
			MenuResponse: {
				type: "object",
				required: ["menu"],
				properties: {
					menu: { $ref: "#/components/schemas/CustomerRestaurantDetail" },
				},
			},
			MenuItemDetailResponse: {
				type: "object",
				required: ["menuItem"],
				properties: {
					menuItem: {
						allOf: [
							{ $ref: "#/components/schemas/CustomerMenuItem" },
							{
								type: "object",
								properties: {
									restaurant: { $ref: "#/components/schemas/MenuItemRestaurant" },
								},
							},
						],
					},
				},
			},
			Review: {
				type: "object",
				properties: {
					id: { type: "string", format: "uuid" },
					orderId: { type: "string", format: "uuid" },
					customerId: { type: "string", format: "uuid" },
					restaurantId: { type: "string", format: "uuid" },
					rating: { type: "integer", minimum: 1, maximum: 5 },
					comment: { type: "string", nullable: true },
					createdAt: { type: "string", format: "date-time" },
					customer: {
						type: "object",
						properties: { fullName: { type: "string" } },
					},
					order: {
						type: "object",
						properties: { reference: { type: "string" } },
					},
				},
			},
			ReviewBody: {
				type: "object",
				required: ["rating"],
				properties: {
					rating: { type: "integer", minimum: 1, maximum: 5, example: 5 },
					comment: { type: "string", maxLength: 1000 },
				},
			},
			ReviewResponse: {
				type: "object",
				properties: {
					message: { type: "string" },
					review: { $ref: "#/components/schemas/Review" },
				},
			},
			RestaurantReviewsResponse: {
				type: "object",
				required: ["reviews", "total", "averageRating", "ratingCount", "page", "limit", "totalPages"],
				properties: {
					reviews: { type: "array", items: { $ref: "#/components/schemas/Review" } },
					total: { type: "integer" },
					averageRating: { type: "number", nullable: true, example: 4.5 },
					ratingCount: { type: "integer" },
					page: { type: "integer" },
					limit: { type: "integer" },
					totalPages: { type: "integer" },
				},
			},

			// ---------- customer profile and addresses ----------

			Address: {
				type: "object",
				properties: {
					id: { type: "string", format: "uuid" },
					userId: { type: "string", format: "uuid" },
					label: { type: "string", nullable: true, example: "Home" },
					recipientName: { type: "string", example: "Alice Mbarga" },
					phone: { type: "string", example: "+237677000001" },
					street: { type: "string", example: "Molyko, near the university gate" },
					city: { type: "string", example: "Buea" },
					landmarkNote: { type: "string", example: "Opposite the blue pharmacy." },
					isDefault: { type: "boolean" },
					createdAt: { type: "string", format: "date-time" },
					updatedAt: { type: "string", format: "date-time" },
				},
			},
			AddressBody: {
				type: "object",
				required: ["recipientName", "phone", "street", "landmarkNote"],
				properties: {
					label: { type: "string", maxLength: 40, example: "Home" },
					recipientName: { type: "string", minLength: 2, maxLength: 80, example: "Alice Mbarga" },
					phone: { type: "string", example: "+237677000001", description: "Cameroon mobile number." },
					street: { type: "string", minLength: 3, maxLength: 200 },
					city: { type: "string", minLength: 2, maxLength: 80, default: "Buea" },
					landmarkNote: { type: "string", minLength: 3, maxLength: 300 },
					isDefault: { type: "boolean", default: false },
				},
			},
			AddressUpdateBody: {
				type: "object",
				minProperties: 1,
				properties: {
					label: { type: "string", maxLength: 40 },
					recipientName: { type: "string", minLength: 2, maxLength: 80 },
					phone: { type: "string", example: "+237677000001" },
					street: { type: "string", minLength: 3, maxLength: 200 },
					city: { type: "string", minLength: 2, maxLength: 80 },
					landmarkNote: { type: "string", minLength: 3, maxLength: 300 },
					isDefault: { type: "boolean" },
				},
			},
			AddressListResponse: {
				type: "object",
				required: ["addresses"],
				properties: {
					addresses: { type: "array", items: { $ref: "#/components/schemas/Address" } },
				},
			},
			AddressResponse: {
				type: "object",
				properties: {
					message: { type: "string" },
					address: { $ref: "#/components/schemas/Address" },
				},
			},
			ProfileUpdateBody: {
				type: "object",
				minProperties: 1,
				properties: {
					fullName: { type: "string", minLength: 2, maxLength: 80 },
					locale: { type: "string", enum: ["en", "fr"] },
				},
			},
			ProfileResponse: {
				type: "object",
				properties: {
					message: { type: "string" },
					user: { $ref: "#/components/schemas/User" },
				},
			},

			// ---------- cart ----------

			CartOption: {
				type: "object",
				properties: {
					id: { type: "string", format: "uuid" },
					name: { type: "string" },
					priceDeltaFcfa: { type: "integer" },
					group: { type: "string" },
					isAvailable: { type: "boolean" },
				},
			},
			CartItem: {
				type: "object",
				properties: {
					id: { type: "string", format: "uuid" },
					menuItemId: { type: "string", format: "uuid" },
					name: { type: "string" },
					description: { type: "string", nullable: true },
					imageUrl: { type: "string", nullable: true },
					category: { type: "string", nullable: true },
					quantity: { type: "integer", minimum: 1, maximum: 99 },
					unitPriceFcfa: { type: "integer", description: "Price stored when the item was added." },
					currentUnitPriceFcfa: { type: "integer", description: "Price including current option deltas." },
					lineTotalFcfa: { type: "integer" },
					priceChanged: { type: "boolean" },
					isAvailable: { type: "boolean" },
					options: { type: "array", items: { $ref: "#/components/schemas/CartOption" } },
				},
			},
			Cart: {
				type: "object",
				properties: {
					id: { type: "string", format: "uuid", nullable: true },
					restaurant: {
						$ref: "#/components/schemas/CartRestaurant",
						nullable: true,
					},
					items: { type: "array", items: { $ref: "#/components/schemas/CartItem" } },
					itemCount: { type: "integer" },
					subtotalFcfa: { type: "integer" },
					deliveryFeeFcfa: { type: "integer", nullable: true },
					minOrderFcfa: { type: "integer" },
					hasIssues: { type: "boolean", description: "True when an item or the restaurant is unavailable, or a price changed." },
					version: { type: "integer" },
					updatedAt: { type: "string", format: "date-time", nullable: true },
				},
			},
			CartResponse: {
				type: "object",
				required: ["cart"],
				properties: {
					message: { type: "string" },
					cart: { $ref: "#/components/schemas/Cart" },
				},
			},
			CartAddBody: {
				type: "object",
				required: ["menuItemId"],
				properties: {
					menuItemId: { type: "string", format: "uuid" },
					quantity: { type: "integer", minimum: 1, maximum: 99, default: 1 },
					optionIds: { type: "array", maxItems: 20, items: { type: "string", format: "uuid" } },
					confirmSwitch: {
						type: "boolean",
						default: false,
						description: "Set to true only after the customer confirms clearing a cart from another restaurant.",
					},
				},
			},
			CartSwitchBody: {
				type: "object",
				required: ["menuItemId"],
				properties: {
					menuItemId: { type: "string", format: "uuid" },
					quantity: { type: "integer", minimum: 1, maximum: 99, default: 1 },
					optionIds: { type: "array", maxItems: 20, items: { type: "string", format: "uuid" } },
				},
			},
			CartUpdateBody: {
				type: "object",
				minProperties: 1,
				properties: {
					quantity: { type: "integer", minimum: 1, maximum: 99 },
					optionIds: { type: "array", maxItems: 20, items: { type: "string", format: "uuid" } },
				},
			},
			RestaurantMismatchResponse: {
				type: "object",
				required: ["message", "code"],
				properties: {
					message: { type: "string" },
					code: { type: "string", enum: ["RESTAURANT_MISMATCH"] },
					details: {
						type: "object",
						properties: {
							currentRestaurant: { $ref: "#/components/schemas/CartRestaurant" },
							newRestaurant: {
								type: "object",
								properties: {
									id: { type: "string", format: "uuid" },
									name: { type: "string" },
								},
							},
						},
					},
				},
			},

			// ---------- orders and payments ----------

			OrderItem: {
				type: "object",
				properties: {
					id: { type: "string", format: "uuid" },
					orderId: { type: "string", format: "uuid" },
					menuItemId: { type: "string", format: "uuid", nullable: true },
					name: { type: "string" },
					unitPriceFcfa: { type: "integer" },
					quantity: { type: "integer" },
					optionsSnapshot: {
						type: "string",
						nullable: true,
						description: "JSON string of the option names and prices at checkout.",
					},
					lineTotalFcfa: { type: "integer" },
					createdAt: { type: "string", format: "date-time" },
				},
			},
			CustomerOrder: {
				allOf: [
					{ $ref: "#/components/schemas/Order" },
					{
						type: "object",
						properties: {
							restaurant: {
								type: "object",
								properties: {
									id: { type: "string", format: "uuid" },
									name: { type: "string" },
									category: { type: "string" },
									imageUrl: { type: "string", nullable: true },
									address: { type: "string" },
									phone: { type: "string" },
									offersDelivery: { type: "boolean" },
									offersPickup: { type: "boolean" },
								},
							},
							items: { type: "array", items: { $ref: "#/components/schemas/OrderItem" } },
							payment: { $ref: "#/components/schemas/Payment" },
							review: {
								type: "object",
								nullable: true,
								properties: {
									id: { type: "string", format: "uuid" },
									rating: { type: "integer" },
									comment: { type: "string", nullable: true },
									createdAt: { type: "string", format: "date-time" },
								},
							},
						},
					},
				],
			},
			OrderDetail: {
				allOf: [
					{ $ref: "#/components/schemas/CustomerOrder" },
					{
						type: "object",
						properties: {
							events: { type: "array", items: { $ref: "#/components/schemas/OrderEvent" } },
							refunds: { type: "array", items: { $ref: "#/components/schemas/Refund" } },
						},
					},
				],
			},
			CheckoutBody: {
				type: "object",
				required: ["fulfilmentMethod"],
				properties: {
					fulfilmentMethod: { type: "string", enum: ["DELIVERY", "PICKUP"] },
					addressId: {
						type: "string",
						format: "uuid",
						description: "Required when fulfilmentMethod is DELIVERY.",
					},
					customerNote: { type: "string", maxLength: 500 },
					paymentMethod: { type: "string", enum: ["ONLINE"], default: "ONLINE" },
				},
			},
			CheckoutResponse: {
				type: "object",
				required: ["message", "order", "payment", "paymentLink", "reused"],
				properties: {
					message: { type: "string" },
					order: { $ref: "#/components/schemas/CustomerOrder" },
					payment: { $ref: "#/components/schemas/Payment" },
					paymentLink: {
						type: "string",
						nullable: true,
						description: "Hosted Fapshi checkout URL. Null in mock mode, where the payment is already successful.",
					},
					reused: {
						type: "boolean",
						description: "True when this is a retry that returned the existing order and payment instead of creating a new Fapshi transaction.",
					},
				},
			},
			OrderListResponse: {
				type: "object",
				required: ["orders", "total", "page", "limit", "totalPages"],
				properties: {
					orders: { type: "array", items: { $ref: "#/components/schemas/CustomerOrder" } },
					total: { type: "integer" },
					page: { type: "integer" },
					limit: { type: "integer" },
					totalPages: { type: "integer" },
				},
			},
			OrderDetailResponse: {
				type: "object",
				required: ["order"],
				properties: {
					order: { $ref: "#/components/schemas/OrderDetail" },
				},
			},
			CancelOrderBody: {
				type: "object",
				properties: {
					reason: { type: "string", minLength: 3, maxLength: 300 },
				},
			},
			CancelOrderResponse: {
				type: "object",
				properties: {
					message: { type: "string" },
					order: { $ref: "#/components/schemas/CustomerOrder" },
					refundPending: {
						type: "boolean",
						description: "True when an online payment succeeded and must be reviewed for a refund.",
					},
				},
			},
			CheckoutConflictResponse: {
				type: "object",
				required: ["message", "code"],
				properties: {
					message: { type: "string" },
					code: {
						type: "string",
						enum: [
							"ITEM_UNAVAILABLE",
							"PRICE_CHANGED",
							"CART_CHANGED",
							"CHECKOUT_IN_PROGRESS",
							"CHECKOUT_FAILED",
						],
					},
					details: {
						type: "object",
						properties: {
							items: {
								type: "array",
								items: {
									type: "object",
									properties: {
										name: { type: "string" },
										oldPriceFcfa: { type: "integer" },
										newPriceFcfa: { type: "integer" },
									},
								},
							},
							orderId: { type: "string", format: "uuid" },
							paymentId: { type: "string", format: "uuid" },
						},
					},
				},
			},
			PaymentListResponse: {
				type: "object",
				required: ["payments", "total", "page", "limit", "totalPages"],
				properties: {
					payments: {
						type: "array",
						items: {
							allOf: [
								{ $ref: "#/components/schemas/Payment" },
								{
									type: "object",
									properties: {
										order: {
											type: "object",
											properties: {
												id: { type: "string", format: "uuid" },
												reference: { type: "string" },
												status: { type: "string" },
												totalFcfa: { type: "integer" },
												placedAt: { type: "string", format: "date-time" },
												restaurant: {
													type: "object",
													properties: {
														id: { type: "string", format: "uuid" },
														name: { type: "string" },
													},
												},
											},
										},
									},
								},
							],
						},
					},
					total: { type: "integer" },
					page: { type: "integer" },
					limit: { type: "integer" },
					totalPages: { type: "integer" },
				},
			},
			ReceiptResponse: {
				type: "object",
				required: ["receipt"],
				properties: {
					receipt: {
						type: "object",
						properties: {
							paymentId: { type: "string", format: "uuid" },
							state: { type: "string" },
							amountFcfa: { type: "integer" },
							provider: { type: "string", nullable: true },
							providerRef: { type: "string", nullable: true },
							createdAt: { type: "string", format: "date-time" },
							updatedAt: { type: "string", format: "date-time" },
							order: {
								type: "object",
								properties: {
									id: { type: "string", format: "uuid" },
									reference: { type: "string" },
									status: { type: "string" },
									totalFcfa: { type: "integer" },
									placedAt: { type: "string", format: "date-time" },
									restaurant: {
										type: "object",
										properties: {
											id: { type: "string", format: "uuid" },
											name: { type: "string" },
											address: { type: "string" },
											phone: { type: "string" },
										},
									},
									items: { type: "array", items: { $ref: "#/components/schemas/OrderItem" } },
								},
							},
						},
					},
				},
			},
			PaymentVerifyResponse: {
				type: "object",
				properties: {
					message: { type: "string" },
					payment: { $ref: "#/components/schemas/Payment" },
					order: { $ref: "#/components/schemas/Order" },
				},
			},

			// ---------- favourites ----------

			Favourite: {
				type: "object",
				properties: {
					id: { type: "string", format: "uuid" },
					customerId: { type: "string", format: "uuid" },
					restaurantId: { type: "string", format: "uuid", nullable: true },
					menuItemId: { type: "string", format: "uuid", nullable: true },
					createdAt: { type: "string", format: "date-time" },
					restaurant: {
						type: "object",
						nullable: true,
						properties: {
							id: { type: "string", format: "uuid" },
							name: { type: "string" },
							category: { type: "string" },
							imageUrl: { type: "string", nullable: true },
							address: { type: "string" },
							status: { type: "string" },
							isOpen: { type: "boolean" },
						},
					},
					menuItem: {
						type: "object",
						nullable: true,
						properties: {
							id: { type: "string", format: "uuid" },
							name: { type: "string" },
							priceFcfa: { type: "integer" },
							imageUrl: { type: "string", nullable: true },
							isAvailable: { type: "boolean" },
							moderationStatus: { type: "string" },
							restaurant: {
								type: "object",
								properties: {
									id: { type: "string", format: "uuid" },
									name: { type: "string" },
									status: { type: "string" },
									isOpen: { type: "boolean" },
								},
							},
						},
					},
				},
			},
			FavouriteBody: {
				type: "object",
				description: "Send exactly one of restaurantId or menuItemId.",
				properties: {
					restaurantId: { type: "string", format: "uuid" },
					menuItemId: { type: "string", format: "uuid" },
				},
			},
			FavouritesResponse: {
				type: "object",
				required: ["favourites"],
				properties: {
					favourites: { type: "array", items: { $ref: "#/components/schemas/Favourite" } },
				},
			},
			FavouriteResponse: {
				type: "object",
				properties: {
					message: { type: "string" },
					favourite: { $ref: "#/components/schemas/Favourite" },
				},
			},

			// ---------- notifications ----------

			Notification: {
				type: "object",
				properties: {
					id: { type: "string", format: "uuid" },
					userId: { type: "string", format: "uuid" },
					type: {
						type: "string",
						enum: ["ORDER", "ORDER_STATUS", "PAYMENT", "CANCELLATION", "REFUND", "ACCOUNT"],
					},
					title: { type: "string" },
					body: { type: "string" },
					orderId: { type: "string", format: "uuid", nullable: true },
					readAt: { type: "string", format: "date-time", nullable: true },
					createdAt: { type: "string", format: "date-time" },
					order: {
						type: "object",
						nullable: true,
						properties: {
							id: { type: "string", format: "uuid" },
							reference: { type: "string" },
						},
					},
				},
			},
			NotificationListResponse: {
				type: "object",
				required: ["notifications", "total", "unreadCount", "page", "limit", "totalPages"],
				properties: {
					notifications: {
						type: "array",
						items: { $ref: "#/components/schemas/Notification" },
					},
					total: { type: "integer" },
					unreadCount: { type: "integer" },
					page: { type: "integer" },
					limit: { type: "integer" },
					totalPages: { type: "integer" },
				},
			},

			// ---------- support and policies ----------

			SupportTicket: {
				type: "object",
				properties: {
					id: { type: "string", format: "uuid" },
					customerId: { type: "string", format: "uuid" },
					orderId: { type: "string", format: "uuid", nullable: true },
					category: {
						type: "string",
						enum: ["ACCOUNT", "ORDER", "PAYMENT", "DELIVERY", "OTHER"],
					},
					subject: { type: "string" },
					message: { type: "string" },
					status: { type: "string", enum: ["OPEN", "IN_PROGRESS", "RESOLVED"] },
					createdAt: { type: "string", format: "date-time" },
					updatedAt: { type: "string", format: "date-time" },
					order: {
						type: "object",
						nullable: true,
						properties: {
							id: { type: "string", format: "uuid" },
							reference: { type: "string" },
							status: { type: "string" },
						},
					},
				},
			},
			SupportTicketBody: {
				type: "object",
				required: ["category", "subject", "message"],
				properties: {
					category: {
						type: "string",
						enum: ["ACCOUNT", "ORDER", "PAYMENT", "DELIVERY", "OTHER"],
					},
					subject: { type: "string", minLength: 3, maxLength: 120 },
					message: { type: "string", minLength: 10, maxLength: 2000 },
					orderId: { type: "string", format: "uuid" },
				},
			},
			SupportTicketResponse: {
				type: "object",
				properties: {
					message: { type: "string" },
					ticket: { $ref: "#/components/schemas/SupportTicket" },
				},
			},
			SupportTicketListResponse: {
				type: "object",
				required: ["tickets", "total", "page", "limit", "totalPages"],
				properties: {
					tickets: { type: "array", items: { $ref: "#/components/schemas/SupportTicket" } },
					total: { type: "integer" },
					page: { type: "integer" },
					limit: { type: "integer" },
					totalPages: { type: "integer" },
				},
			},
			SupportTicketDetailResponse: {
				type: "object",
				required: ["ticket"],
				properties: {
					ticket: { $ref: "#/components/schemas/SupportTicket" },
				},
			},
			SupportContactResponse: {
				type: "object",
				required: ["contact"],
				properties: {
					contact: {
						type: "object",
						properties: {
							phone: { type: "string", nullable: true, example: "+237677000000" },
							email: { type: "string", nullable: true, example: "support@resto.cm" },
							hours: { type: "string", nullable: true, example: "Every day, 08:00 - 21:00" },
						},
					},
				},
			},
			PolicySummary: {
				type: "object",
				properties: {
					slug: { type: "string", example: "refunds" },
					title: { type: "string", example: "Refund Policy" },
					updatedAt: { type: "string", example: "2026-12-03" },
				},
			},
			Policy: {
				allOf: [
					{ $ref: "#/components/schemas/PolicySummary" },
					{
						type: "object",
						properties: {
							sections: {
								type: "array",
								items: {
									type: "object",
									properties: {
										heading: { type: "string" },
										body: { type: "string" },
									},
								},
							},
						},
					},
				],
			},
			PoliciesResponse: {
				type: "object",
				required: ["policies"],
				properties: {
					policies: {
						type: "array",
						items: { $ref: "#/components/schemas/PolicySummary" },
					},
				},
			},
			PolicyResponse: {
				type: "object",
				required: ["policy"],
				properties: {
					policy: { $ref: "#/components/schemas/Policy" },
				},
			},

			// ---------- webhooks ----------

			FapshiWebhookBody: {
				type: "object",
				description: "The same transaction object returned by GET /payment-status/:transId.",
				required: ["transId", "status"],
				properties: {
					transId: { type: "string" },
					status: {
						type: "string",
						enum: ["CREATED", "PENDING", "SUCCESSFUL", "FAILED", "EXPIRED"],
					},
					amount: { type: "integer" },
					externalId: { type: "string", nullable: true },
					userId: { type: "string", nullable: true },
					dateInitiated: { type: "string", format: "date-time" },
				},
			},
			WebhookResponse: {
				type: "object",
				properties: {
					message: { type: "string" },
					ignored: { type: "boolean" },
				},
			},
		},
	},
	paths: {
		"/health": {
			get: {
				operationId: "health",
				summary: "Health check",
				security: [],
				responses: {
					"200": {
						description: "Server is running",
						content: {
							"application/json": {
								schema: {
									type: "object",
									properties: {
										ok: { type: "string", example: "ok" },
										message: { type: "string", example: "The server is running" },
									},
								},
							},
						},
					},
				},
			},
		},
		"/api/auth/register": {
			post: {
				tags: ["Auth"],
				operationId: "register",
				summary: "Create a customer or merchant account",
				security: [],
				parameters: [{ $ref: "#/components/parameters/DeviceId" }],
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/RegisterBody" },
						},
					},
				},
				responses: {
					"201": {
						description: "Account created and session started",
						headers: {
							"Set-Cookie": {
								description: "Sets the HttpOnly refreshToken cookie.",
								schema: { type: "string" },
							},
						},
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/SessionResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"409": {
						description: "This email is already registered.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/auth/otp/request": {
			post: {
				tags: ["Auth"],
				operationId: "requestRiderOtp",
				summary: "Send a rider signup code",
				description: "Creates a six-digit code for a Cameroon phone number. There is no SMS provider yet, so the code is printed in the server log as `[otp] <phone>: <code>`.",
				security: [],
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/OtpRequestBody" },
						},
					},
				},
				responses: {
					"200": {
						description: "Code created",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/MessageResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"409": {
						description: "This phone number is already registered.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"429": {
						description: "Resend cooldown (60 seconds) or rate limit reached.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/auth/register/rider": {
			post: {
				tags: ["Auth"],
				operationId: "registerRider",
				summary: "Verify the code and create a rider account",
				security: [],
				parameters: [{ $ref: "#/components/parameters/DeviceId" }],
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/RiderRegisterBody" },
						},
					},
				},
				responses: {
					"201": {
						description: "Rider created and session started",
						headers: {
							"Set-Cookie": {
								description: "Sets the HttpOnly refreshToken cookie.",
								schema: { type: "string" },
							},
						},
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/SessionResponse" },
							},
						},
					},
					"400": {
						description: "Invalid code, expired code or code already used.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"409": {
						description: "This phone number or email is already registered.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"429": {
						description: "Too many incorrect code attempts or rate limit reached.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/auth/login": {
			post: {
				tags: ["Auth"],
				operationId: "login",
				summary: "Log in with email or phone",
				description: "Non-admin accounts receive `{ user, accessToken }` plus the refresh cookie. Admin accounts receive an MFA challenge instead and must complete `/api/auth/admin/mfa/verify` or `/api/auth/admin/mfa/enable`.",
				security: [],
				parameters: [{ $ref: "#/components/parameters/DeviceId" }],
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/LoginBody" },
						},
					},
				},
				responses: {
					"200": {
						description: "Session created, or an admin MFA challenge",
						headers: {
							"Set-Cookie": {
								description: "Set only when a session is created, not for the admin MFA challenge.",
								schema: { type: "string" },
							},
						},
						content: {
							"application/json": {
								schema: {
									oneOf: [
										{ $ref: "#/components/schemas/SessionResponse" },
										{ $ref: "#/components/schemas/MfaChallenge" },
									],
								},
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"401": {
						description: "The email/phone or password is incorrect.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"403": {
						description: "The account is not active, or the admin has no role assigned.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"423": {
						description: "The account is locked after too many failed attempts.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/auth/refresh": {
			post: {
				tags: ["Auth"],
				operationId: "refreshSession",
				summary: "Rotate the refresh token and return a new access token",
				description: "Requires the HttpOnly refreshToken cookie. The old token is marked used and a new cookie is set. Reusing an old token revokes the whole token family.",
				security: [{ refreshCookie: [] }],
				responses: {
					"200": {
						description: "New access token; the refresh cookie is rotated",
						headers: {
							"Set-Cookie": {
								description: "Replaces the refreshToken cookie with the rotated token.",
								schema: { type: "string" },
							},
						},
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/AccessTokenResponse" },
							},
						},
					},
					"401": {
						description: "Refresh cookie missing, invalid, expired, revoked or already used.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"403": {
						description: "The account is no longer active.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/auth/logout": {
			post: {
				tags: ["Auth"],
				operationId: "logout",
				summary: "Revoke the current refresh token",
				description: "Requires the HttpOnly refreshToken cookie. The cookie is cleared even if the token was already revoked.",
				security: [{ refreshCookie: [] }],
				responses: {
					"200": {
						description: "Logged out and cookie cleared",
						headers: {
							"Set-Cookie": {
								description: "Clears the refreshToken cookie.",
								schema: { type: "string" },
							},
						},
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/MessageResponse" },
							},
						},
					},
					"401": {
						description: "The refresh cookie is missing.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/auth/logout-all": {
			post: {
				tags: ["Auth"],
				operationId: "logoutAllDevices",
				summary: "Revoke every session for the signed-in user",
				responses: {
					"200": {
						description: "All refresh tokens revoked and cookie cleared",
						headers: {
							"Set-Cookie": {
								description: "Clears the refreshToken cookie.",
								schema: { type: "string" },
							},
						},
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/MessageResponse" },
							},
						},
					},
					"401": { $ref: "#/components/responses/Unauthorized" },
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/auth/forgot-password": {
			post: {
				tags: ["Auth"],
				operationId: "forgotPassword",
				summary: "Request a password reset link",
				description: "Always returns the same message so the endpoint does not reveal whether an email exists. There is no email provider yet, so the link is printed in the server log.",
				security: [],
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/ForgotPasswordBody" },
						},
					},
				},
				responses: {
					"200": {
						description: "Reset link sent if the email exists",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/MessageResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/auth/reset-password": {
			post: {
				tags: ["Auth"],
				operationId: "resetPassword",
				summary: "Set a new password with a reset token",
				security: [],
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/ResetPasswordBody" },
						},
					},
				},
				responses: {
					"200": {
						description: "Password updated and existing sessions revoked",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/MessageResponse" },
							},
						},
					},
					"400": {
						description: "Invalid, expired or already used reset token.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/auth/phone/change/request": {
			post: {
				tags: ["Auth"],
				operationId: "requestPhoneChangeCode",
				summary: "Send a code before changing a rider phone number",
				description: "Riders only. The code is printed in the server log while there is no SMS provider.",
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/OtpRequestBody" },
						},
					},
				},
				responses: {
					"200": {
						description: "Code created",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/MessageResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"401": { $ref: "#/components/responses/Unauthorized" },
					"403": {
						description: "This route is for riders only.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"409": {
						description: "This phone number is already registered.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"429": {
						description: "Resend cooldown (60 seconds) or rate limit reached.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/auth/phone/change/verify": {
			post: {
				tags: ["Auth"],
				operationId: "verifyPhoneChangeCode",
				summary: "Verify the code and update the rider phone number",
				description: "Riders only.",
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/PhoneChangeVerifyBody" },
						},
					},
				},
				responses: {
					"200": {
						description: "Phone updated",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/MessageResponse" },
							},
						},
					},
					"400": {
						description: "Invalid, expired or already used code.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"401": { $ref: "#/components/responses/Unauthorized" },
					"403": {
						description: "This route is for riders only.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"409": {
						description: "This phone number is already registered.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"429": {
						description: "Too many incorrect attempts or rate limit reached.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/auth/me": {
			get: {
				tags: ["Auth"],
				operationId: "getMe",
				summary: "Return the signed-in user",
				responses: {
					"200": {
						description: "Current user",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/MeResponse" },
							},
						},
					},
					"401": { $ref: "#/components/responses/Unauthorized" },
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/auth/admin/mfa/setup": {
			post: {
				tags: ["Auth"],
				operationId: "setupAdminMfa",
				summary: "Start admin two-factor enrolment",
				description: "Uses the short-lived mfaToken from an admin login. Returns a TOTP secret and otpauth URI. Call `/admin/mfa/enable` with the first code to finish.",
				security: [],
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/MfaTokenBody" },
						},
					},
				},
				responses: {
					"200": {
						description: "Secret and otpauth URI",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/MfaSetupResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"401": {
						description: "Invalid or expired mfaToken.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"409": {
						description: "Two-factor authentication is already enabled.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/auth/admin/mfa/enable": {
			post: {
				tags: ["Auth"],
				operationId: "enableAdminMfa",
				summary: "Confirm the first code and open the admin session",
				security: [],
				parameters: [{ $ref: "#/components/parameters/DeviceId" }],
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/MfaCodeBody" },
						},
					},
				},
				responses: {
					"200": {
						description: "Session, access token and eight one-time recovery codes",
						headers: {
							"Set-Cookie": {
								description: "Sets the HttpOnly refreshToken cookie (8-hour admin lifetime).",
								schema: { type: "string" },
							},
						},
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/MfaEnableResponse" },
							},
						},
					},
					"400": {
						description: "Validation failed, setup was not started, or the stored secret could not be read.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"401": {
						description: "Invalid mfaToken or wrong authenticator code.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"409": {
						description: "Two-factor authentication is already enabled.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/auth/admin/mfa/verify": {
			post: {
				tags: ["Auth"],
				operationId: "verifyAdminMfa",
				summary: "Complete an admin login with a TOTP or recovery code",
				security: [],
				parameters: [{ $ref: "#/components/parameters/DeviceId" }],
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/MfaCodeBody" },
						},
					},
				},
				responses: {
					"200": {
						description: "Session and access token",
						headers: {
							"Set-Cookie": {
								description: "Sets the HttpOnly refreshToken cookie (8-hour admin lifetime).",
								schema: { type: "string" },
							},
						},
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/SessionResponse" },
							},
						},
					},
					"400": {
						description: "Validation failed, MFA is not set up, or the stored secret could not be read.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"401": {
						description: "Invalid mfaToken or wrong authenticator/recovery code.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/auth/admin/mfa/disable": {
			post: {
				tags: ["Auth"],
				operationId: "disableAdminMfa",
				summary: "Turn two-factor authentication off",
				description: "Admins only. Requires the current password and a valid authenticator code.",
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/MfaDisableBody" },
						},
					},
				},
				responses: {
					"200": {
						description: "Two-factor authentication disabled",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/MessageResponse" },
							},
						},
					},
					"400": {
						description: "Validation failed or two-factor authentication is not enabled.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"401": {
						description: "Wrong password or wrong authenticator code.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"403": { $ref: "#/components/responses/Forbidden" },
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/auth/admin/step-up": {
			post: {
				tags: ["Auth"],
				operationId: "stepUpAdmin",
				summary: "Confirm a sensitive action and get a stepped-up access token",
				description: "Admins only. The returned token carries `stepUpAt` and is accepted by refunds, wallet adjustments and permanent bans for five minutes.",
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/StepUpBody" },
						},
					},
				},
				responses: {
					"200": {
						description: "New access token with stepUpAt",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/AccessTokenResponse" },
							},
						},
					},
					"400": {
						description: "Validation failed or two-factor authentication is not set up.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"401": {
						description: "Wrong authenticator code.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"403": { $ref: "#/components/responses/Forbidden" },
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/admin/audit": {
			get: {
				tags: ["Admin"],
				operationId: "getAuditLogs",
				summary: "Read the append-only audit log",
				description: "Super admins only. Rows cannot be edited or deleted (database triggers enforce this).",
				parameters: [
					{ $ref: "#/components/parameters/Page" },
					{ $ref: "#/components/parameters/Limit" },
					{ name: "action", in: "query", schema: { type: "string" }, description: "Case-insensitive partial match." },
					{ name: "targetType", in: "query", schema: { type: "string" }, description: "Exact match, for example `User`." },
					{ name: "targetId", in: "query", schema: { type: "string" } },
					{ name: "actorId", in: "query", schema: { type: "string", format: "uuid" } },
					{ name: "from", in: "query", schema: { type: "string", format: "date-time" } },
					{ name: "to", in: "query", schema: { type: "string", format: "date-time" } },
				],
				responses: {
					"200": {
						description: "One page of audit rows, newest first",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/AuditPage" },
							},
						},
					},
					"400": {
						description: "Invalid query values, or the from date is after the to date.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"403": { $ref: "#/components/responses/Forbidden" },
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/admin/users": {
			get: {
				tags: ["Admin"],
				operationId: "getUsers",
				summary: "Search accounts across every role",
				description: "Support and super admins.",
				parameters: [
					{ $ref: "#/components/parameters/Page" },
					{ $ref: "#/components/parameters/Limit" },
					{ name: "q", in: "query", schema: { type: "string" }, description: "Name, email or phone." },
					{
						name: "type",
						in: "query",
						schema: { type: "string", enum: ["CUSTOMER", "MERCHANT", "RIDER", "ADMIN"] },
					},
					{
						name: "status",
						in: "query",
						schema: { type: "string", enum: ["ACTIVE", "SUSPENDED", "BANNED", "DELETED"] },
					},
				],
				responses: {
					"200": {
						description: "One page of accounts, newest first",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/UserPage" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/admin/users/{id}": {
			get: {
				tags: ["Admin"],
				operationId: "getUserById",
				summary: "Load one account with wallet and activity counts",
				parameters: [{ $ref: "#/components/parameters/Id" }],
				responses: {
					"200": {
						description: "The account",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/UserDetailResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"404": { $ref: "#/components/responses/NotFound" },
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/admin/users/{id}/status": {
			patch: {
				tags: ["Admin"],
				operationId: "updateUserStatus",
				summary: "Suspend, ban or reactivate an account",
				description: "Support may suspend or reactivate. Only a super admin may ban, and a ban needs a stepped-up token. Suspending or banning revokes the account's sessions.",
				parameters: [{ $ref: "#/components/parameters/Id" }],
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/StatusBody" },
						},
					},
				},
				responses: {
					"200": {
						description: "Status updated",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/AdminUserStatusResponse" },
							},
						},
					},
					"400": {
						description: "Validation failed, you targeted your own account, or this is the last active super admin.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"403": {
						description: "Not allowed for this role, another admin was targeted, or the ban is missing step-up.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"404": { $ref: "#/components/responses/NotFound" },
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/admin/users/{id}/credential-reset": {
			post: {
				tags: ["Admin"],
				operationId: "resetUserCredentials",
				summary: "Reset an account password and sign it out everywhere",
				description: "Returns a temporary password once. Only a super admin may reset another admin's password.",
				parameters: [{ $ref: "#/components/parameters/Id" }],
				responses: {
					"200": {
						description: "Password reset and sessions revoked",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/CredentialResetResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"403": {
						description: "Only a super admin may reset another admin's password.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"404": { $ref: "#/components/responses/NotFound" },
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/admin/admins": {
			get: {
				tags: ["Admin"],
				operationId: "getAdmins",
				summary: "List admin accounts",
				description: "Super admins only. Includes whether MFA is enabled.",
				parameters: [
					{ $ref: "#/components/parameters/Page" },
					{ $ref: "#/components/parameters/Limit" },
				],
				responses: {
					"200": {
						description: "Admin accounts, oldest first",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/AdminPage" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
			post: {
				tags: ["Admin"],
				operationId: "createAdminAccount",
				summary: "Create an admin account",
				description: "Super admins only. The new admin must set up MFA at first login.",
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/CreateAdminBody" },
						},
					},
				},
				responses: {
					"201": {
						description: "Admin created",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/CreateAdminResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"409": {
						description: "An account with this email already exists.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/admin/admins/{id}/role": {
			patch: {
				tags: ["Admin"],
				operationId: "updateAdminRole",
				summary: "Change an admin sub-role",
				description: "Super admins only. Signs the admin out so old tokens cannot keep the old role.",
				parameters: [{ $ref: "#/components/parameters/Id" }],
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/AdminRoleBody" },
						},
					},
				},
				responses: {
					"200": {
						description: "Role updated and sessions revoked",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/AdminRoleResponse" },
							},
						},
					},
					"400": {
						description: "Validation failed or this would remove the last super admin.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"403": { $ref: "#/components/responses/Forbidden" },
					"404": { $ref: "#/components/responses/NotFound" },
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/admin/applications": {
			get: {
				tags: ["Admin"],
				operationId: "getApplications",
				summary: "List merchant or rider applications",
				description: "Admin verifiers and super admins.",
				parameters: [
					{ $ref: "#/components/parameters/Page" },
					{ $ref: "#/components/parameters/Limit" },
					{
						name: "type",
						in: "query",
						schema: { type: "string", enum: ["merchant", "rider"], default: "merchant" },
					},
					{
						name: "status",
						in: "query",
						schema: { type: "string", enum: ["PENDING", "APPROVED", "REJECTED"] },
					},
				],
				responses: {
					"200": {
						description: "One page of applications, oldest first",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/ApplicationPage" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/admin/applications/{type}/{id}": {
			get: {
				tags: ["Admin"],
				operationId: "getApplicationById",
				summary: "Load one application with its documents",
				parameters: [
					{ $ref: "#/components/parameters/ApplicationType" },
					{ $ref: "#/components/parameters/Id" },
				],
				responses: {
					"200": {
						description: "The application and its applicant",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/ApplicationDetailResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"404": { $ref: "#/components/responses/NotFound" },
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/admin/applications/{type}/{id}/decision": {
			post: {
				tags: ["Admin"],
				operationId: "decideApplication",
				summary: "Approve or reject an application",
				description: "Requires an Idempotency-Key. Approval creates the restaurant (merchant) or verifies the rider profile (rider). Only a pending application can be decided.",
				parameters: [
					{ $ref: "#/components/parameters/ApplicationType" },
					{ $ref: "#/components/parameters/Id" },
					{ $ref: "#/components/parameters/IdempotencyKey" },
				],
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/DecisionBody" },
						},
					},
				},
				responses: {
					"200": {
						description: "Decision saved",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/DecisionResponse" },
							},
						},
					},
					"400": {
						description: "Validation failed, or the Idempotency-Key header is missing or too long.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"403": { $ref: "#/components/responses/Forbidden" },
					"404": { $ref: "#/components/responses/NotFound" },
					"409": {
						description: "Already reviewed, still being processed, or the key was reused with a different body.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/admin/moderation": {
			get: {
				tags: ["Admin"],
				operationId: "getModerationQueue",
				summary: "List reported content",
				description: "Support and super admins. Each report includes the reported menu item or restaurant, when it still exists.",
				parameters: [
					{ $ref: "#/components/parameters/Page" },
					{ $ref: "#/components/parameters/Limit" },
					{ name: "status", in: "query", schema: { type: "string", enum: ["OPEN", "RESOLVED"] } },
				],
				responses: {
					"200": {
						description: "One page of reports, newest first",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/ModerationPage" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/admin/moderation/{id}/action": {
			post: {
				tags: ["Admin"],
				operationId: "moderateReport",
				summary: "Flag, hide, restore or remove reported content",
				description: "Requires an Idempotency-Key. Resolves the report and updates the reported content in one transaction. A restaurant can be hidden or restored but not flagged.",
				parameters: [
					{ $ref: "#/components/parameters/Id" },
					{ $ref: "#/components/parameters/IdempotencyKey" },
				],
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/ModerationActionBody" },
						},
					},
				},
				responses: {
					"200": {
						description: "Report resolved",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/ModerationActionResponse" },
							},
						},
					},
					"400": {
						description: "Validation failed, the Idempotency-Key is missing, or a restaurant was flagged.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"403": { $ref: "#/components/responses/Forbidden" },
					"404": { $ref: "#/components/responses/NotFound" },
					"409": {
						description: "Report already resolved, its target was deleted, it is still processing, or the key was reused with a different body.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/admin/restaurants": {
			get: {
				tags: ["Admin"],
				operationId: "getRestaurants",
				summary: "List restaurant listings",
				description: "Support and super admins.",
				parameters: [
					{ $ref: "#/components/parameters/Page" },
					{ $ref: "#/components/parameters/Limit" },
					{ name: "q", in: "query", schema: { type: "string" }, description: "Partial restaurant name." },
					{
						name: "status",
						in: "query",
						schema: { type: "string", enum: ["PENDING", "APPROVED", "SUSPENDED"] },
					},
				],
				responses: {
					"200": {
						description: "One page of restaurants, newest first",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/RestaurantPage" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/admin/restaurants/{id}": {
			get: {
				tags: ["Admin"],
				operationId: "getRestaurantById",
				summary: "Load one restaurant with its owner and menu",
				parameters: [{ $ref: "#/components/parameters/Id" }],
				responses: {
					"200": {
						description: "The restaurant and its menu items",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/RestaurantDetailResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"404": { $ref: "#/components/responses/NotFound" },
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/admin/menu-items/{id}": {
			patch: {
				tags: ["Admin"],
				operationId: "updateMenuItem",
				summary: "Edit a menu item",
				description: "Support and super admins. Correct the name, price or availability of a menu item. At least one field is required.",
				parameters: [{ $ref: "#/components/parameters/Id" }],
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/MenuItemUpdateBody" },
						},
					},
				},
				responses: {
					"200": {
						description: "Menu item updated",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/MenuItemUpdateResponse" },
							},
						},
					},
					"400": {
						description: "No fields sent or invalid values.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"403": { $ref: "#/components/responses/Forbidden" },
					"404": { $ref: "#/components/responses/NotFound" },
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/admin/restaurants/{id}/status": {
			patch: {
				tags: ["Admin"],
				operationId: "updateRestaurantStatus",
				summary: "Suspend or restore a restaurant listing",
				description: "Suspending also closes the restaurant immediately.",
				parameters: [{ $ref: "#/components/parameters/Id" }],
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/RestaurantStatusBody" },
						},
					},
				},
				responses: {
					"200": {
						description: "Status updated",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/RestaurantStatusResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"404": { $ref: "#/components/responses/NotFound" },
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/admin/orders/{id}/timeline": {
			get: {
				tags: ["Admin"],
				operationId: "getOrderTimeline",
				summary: "Read an order's log, payment and rider location",
				description: "Support, finance and super admins.",
				parameters: [{ $ref: "#/components/parameters/Id" }],
				responses: {
					"200": {
						description: "Order timeline",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/OrderTimelineResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"404": { $ref: "#/components/responses/NotFound" },
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/admin/orders/{id}/refund": {
			post: {
				tags: ["Admin"],
				operationId: "refundOrder",
				summary: "Refund part or all of an online payment",
				description: "Finance and super admins. Requires a stepped-up token and an Idempotency-Key. The total refunded can never exceed the payment amount.",
				parameters: [
					{ $ref: "#/components/parameters/Id" },
					{ $ref: "#/components/parameters/IdempotencyKey" },
				],
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/RefundBody" },
						},
					},
				},
				responses: {
					"200": {
						description: "Refund recorded",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/RefundResponse" },
							},
						},
					},
					"400": {
						description: "Validation failed, missing Idempotency-Key, no online payment, already fully refunded, or amount above the remaining balance.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"403": {
						description: "Wrong role or missing step-up.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"404": { $ref: "#/components/responses/NotFound" },
					"409": {
						description: "A concurrent refund changed the payment, it is still processing, or the key was reused with a different body.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/admin/orders/{id}/reassign": {
			post: {
				tags: ["Admin"],
				operationId: "reassignOrder",
				summary: "Move an active order to another verified rider",
				description: "Finance and super admins. Requires an Idempotency-Key. The order must still be PLACED, ACCEPTED, PREPARING, READY_FOR_PICKUP or OUT_FOR_DELIVERY, and the rider must be active and verified.",
				parameters: [
					{ $ref: "#/components/parameters/Id" },
					{ $ref: "#/components/parameters/IdempotencyKey" },
				],
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/ReassignBody" },
						},
					},
				},
				responses: {
					"200": {
						description: "Order reassigned",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/ReassignResponse" },
							},
						},
					},
					"400": {
						description: "Validation failed, missing Idempotency-Key, order closed, same rider already assigned, or rider inactive/unverified.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"403": { $ref: "#/components/responses/Forbidden" },
					"404": { $ref: "#/components/responses/NotFound" },
					"409": {
						description: "The order changed at the same time, it is still processing, or the key was reused with a different body.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/admin/wallets/{id}": {
			get: {
				tags: ["Admin"],
				operationId: "getWallet",
				summary: "Load a wallet and its latest ledger entries",
				description: "Finance and super admins. Returns the 50 newest ledger entries.",
				parameters: [{ $ref: "#/components/parameters/Id" }],
				responses: {
					"200": {
						description: "The wallet",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/WalletDetailResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"404": { $ref: "#/components/responses/NotFound" },
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/admin/wallets/{id}/adjust": {
			post: {
				tags: ["Admin"],
				operationId: "adjustWallet",
				summary: "Add or remove money from a wallet",
				description: "Finance and super admins. Requires a stepped-up token and an Idempotency-Key. The balance can never go below zero.",
				parameters: [
					{ $ref: "#/components/parameters/Id" },
					{ $ref: "#/components/parameters/IdempotencyKey" },
				],
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/WalletAdjustBody" },
						},
					},
				},
				responses: {
					"200": {
						description: "Wallet adjusted and a ledger row written",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/WalletAdjustResponse" },
							},
						},
					},
					"400": {
						description: "Validation failed, the amount is zero, the Idempotency-Key is missing, or the balance would go negative.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"403": {
						description: "Wrong role or missing step-up.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"404": { $ref: "#/components/responses/NotFound" },
					"409": {
						description: "It is still processing, or the key was reused with a different body.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/admin/analytics": {
			get: {
				tags: ["Admin"],
				operationId: "getAnalyticsReport",
				summary: "Read the KPI dashboard",
				description: "Analysts and super admins. Defaults to the last 30 days. GMV excludes cancelled, rejected and failed orders; commission is counted on completed orders only.",
				parameters: [
					{ name: "from", in: "query", schema: { type: "string", format: "date-time" } },
					{ name: "to", in: "query", schema: { type: "string", format: "date-time" } },
				],
				responses: {
					"200": {
						description: "Active orders, DAU, GMV, commission, delivery time, status counts and the daily series",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/Analytics" },
							},
						},
					},
					"400": {
						description: "Invalid dates, or from is after to.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"403": { $ref: "#/components/responses/Forbidden" },
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/admin/reconciliation": {
			get: {
				tags: ["Admin"],
				operationId: "getReconciliationReport",
				summary: "Read payment, refund and payout totals",
				description: "Finance and super admins. Also lists payments stuck in the UNKNOWN state.",
				responses: {
					"200": {
						description: "Totals plus the UNKNOWN payments",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/Reconciliation" },
							},
						},
					},
					"403": { $ref: "#/components/responses/Forbidden" },
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/admin/settings": {
			get: {
				tags: ["Admin"],
				operationId: "getPlatformSettings",
				summary: "Read platform settings",
				description: "Super admins only.",
				responses: {
					"200": {
						description: "All settings",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/SettingsResponse" },
							},
						},
					},
					"403": { $ref: "#/components/responses/Forbidden" },
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
			put: {
				tags: ["Admin"],
				operationId: "updatePlatformSettings",
				summary: "Update platform settings",
				description: "Super admins only. Numeric settings must be whole, non-negative numbers; the commission percentage cannot exceed 100. Each key may appear once.",
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/SettingsBody" },
						},
					},
				},
				responses: {
					"200": {
						description: "Settings saved and the full list returned",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/UpdateSettingsResponse" },
							},
						},
					},
					"400": {
						description: "Unknown key, duplicate key, or invalid value.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"403": { $ref: "#/components/responses/Forbidden" },
					"429": { $ref: "#/components/responses/TooManyRequests" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},

		// ---------- public catalogue, reviews and policies ----------

		"/api/restaurants": {
			get: {
				tags: ["Catalogue"],
				operationId: "listRestaurants",
				summary: "Discover restaurants",
				description: "Public. Returns approved restaurants, newest open first. Search matches the name, category, description and address.",
				security: [],
				parameters: [
					{ $ref: "#/components/parameters/Page" },
					{ $ref: "#/components/parameters/Limit" },
					{
						name: "q",
						in: "query",
						schema: { type: "string", maxLength: 100 },
						description: "Search text.",
					},
					{
						name: "category",
						in: "query",
						schema: { type: "string", maxLength: 80 },
						description: "Restaurant category, case-insensitive.",
					},
					{
						name: "availability",
						in: "query",
						schema: { type: "string", enum: ["open", "closed"] },
						description: "Filter by whether the restaurant is currently open.",
					},
				],
				responses: {
					"200": {
						description: "A page of restaurants",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/RestaurantListResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/restaurants/{id}": {
			get: {
				tags: ["Catalogue"],
				operationId: "getRestaurant",
				summary: "Get one restaurant with its menu",
				description: "Public. Only approved restaurants are returned. Only visible menu items are included.",
				security: [],
				parameters: [{ $ref: "#/components/parameters/Id" }],
				responses: {
					"200": {
						description: "Restaurant details, menu and average rating",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/CustomerRestaurantDetailResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"404": { $ref: "#/components/responses/NotFound" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/restaurants/{id}/menu": {
			get: {
				tags: ["Catalogue"],
				operationId: "getRestaurantMenu",
				summary: "Get a restaurant menu",
				description: "Public. Returns the restaurant and its visible menu, filtered by an optional search term and category.",
				security: [],
				parameters: [
					{ $ref: "#/components/parameters/Id" },
					{
						name: "q",
						in: "query",
						schema: { type: "string", maxLength: 100 },
						description: "Matches the item name or description.",
					},
					{
						name: "category",
						in: "query",
						schema: { type: "string", maxLength: 80 },
						description: "Menu category, case-insensitive.",
					},
				],
				responses: {
					"200": {
						description: "Restaurant and filtered menu",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/MenuResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"404": { $ref: "#/components/responses/NotFound" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/restaurants/{id}/reviews": {
			get: {
				tags: ["Catalogue"],
				operationId: "listRestaurantReviews",
				summary: "List restaurant reviews",
				description: "Public. Returns reviews newest first plus the average rating and count.",
				security: [],
				parameters: [
					{ $ref: "#/components/parameters/Id" },
					{ $ref: "#/components/parameters/Page" },
					{ $ref: "#/components/parameters/Limit" },
				],
				responses: {
					"200": {
						description: "A page of reviews and the rating summary",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/RestaurantReviewsResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/menu-items/{id}": {
			get: {
				tags: ["Catalogue"],
				operationId: "getMenuItem",
				summary: "Get one menu item",
				description: "Public. Returns a visible menu item, its option groups and its restaurant.",
				security: [],
				parameters: [{ $ref: "#/components/parameters/Id" }],
				responses: {
					"200": {
						description: "Menu item with options",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/MenuItemDetailResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"404": { $ref: "#/components/responses/NotFound" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/policies": {
			get: {
				tags: ["Catalogue"],
				operationId: "listPolicies",
				summary: "List policy pages",
				description: "Public. Lists the static policy pages customers can open.",
				security: [],
				responses: {
					"200": {
						description: "Policy summaries",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/PoliciesResponse" },
							},
						},
					},
				},
			},
		},
		"/api/policies/{slug}": {
			get: {
				tags: ["Catalogue"],
				operationId: "getPolicy",
				summary: "Get one policy page",
				description: "Public. Slugs are lowercase letters, digits and hyphens, for example `terms`, `privacy`, `refunds` and `delivery`.",
				security: [],
				parameters: [
					{
						name: "slug",
						in: "path",
						required: true,
						schema: { type: "string", pattern: "^[a-z0-9-]+$" },
					},
				],
				responses: {
					"200": {
						description: "The policy page",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/PolicyResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"404": { $ref: "#/components/responses/NotFound" },
				},
			},
		},

		// ---------- profile and addresses ----------

		"/api/me": {
			get: {
				tags: ["Customer"],
				operationId: "getMyProfile",
				summary: "Get my profile",
				responses: {
					"200": {
						description: "The signed-in customer",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/MeResponse" },
							},
						},
					},
					"401": { $ref: "#/components/responses/Unauthorized" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"404": { $ref: "#/components/responses/NotFound" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
			patch: {
				tags: ["Customer"],
				operationId: "updateMyProfile",
				summary: "Update my profile",
				description: "Changes the display name or language. Email and phone changes need a verification step and are not available here.",
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/ProfileUpdateBody" },
						},
					},
				},
				responses: {
					"200": {
						description: "Profile updated",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/ProfileResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"401": { $ref: "#/components/responses/Unauthorized" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"404": { $ref: "#/components/responses/NotFound" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/me/addresses": {
			get: {
				tags: ["Customer"],
				operationId: "listMyAddresses",
				summary: "List my saved addresses",
				responses: {
					"200": {
						description: "Saved addresses, default first",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/AddressListResponse" },
							},
						},
					},
					"401": { $ref: "#/components/responses/Unauthorized" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
			post: {
				tags: ["Customer"],
				operationId: "createMyAddress",
				summary: "Save a delivery address",
				description: "The landmark note is required because Buea addresses are landmark-relative. Setting isDefault clears the previous default.",
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/AddressBody" },
						},
					},
				},
				responses: {
					"201": {
						description: "Address saved",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/AddressResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"401": { $ref: "#/components/responses/Unauthorized" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/me/addresses/{id}": {
			patch: {
				tags: ["Customer"],
				operationId: "updateMyAddress",
				summary: "Edit a saved address",
				parameters: [{ $ref: "#/components/parameters/Id" }],
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/AddressUpdateBody" },
						},
					},
				},
				responses: {
					"200": {
						description: "Address updated",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/AddressResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"401": { $ref: "#/components/responses/Unauthorized" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"404": { $ref: "#/components/responses/NotFound" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
			delete: {
				tags: ["Customer"],
				operationId: "deleteMyAddress",
				summary: "Remove a saved address",
				description: "Soft-deletes the address. If it was the default, the newest remaining address becomes the default.",
				parameters: [{ $ref: "#/components/parameters/Id" }],
				responses: {
					"200": {
						description: "Address removed",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/MessageResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"401": { $ref: "#/components/responses/Unauthorized" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"404": { $ref: "#/components/responses/NotFound" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},

		// ---------- cart ----------

		"/api/cart": {
			get: {
				tags: ["Cart"],
				operationId: "getMyCart",
				summary: "Get my cart",
				description: "Returns the active cart, or an empty cart shape when nothing was added yet.",
				responses: {
					"200": {
						description: "The active cart",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/CartResponse" },
							},
						},
					},
					"401": { $ref: "#/components/responses/Unauthorized" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
			delete: {
				tags: ["Cart"],
				operationId: "clearMyCart",
				summary: "Empty my cart",
				responses: {
					"200": {
						description: "Cart emptied",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/CartResponse" },
							},
						},
					},
					"401": { $ref: "#/components/responses/Unauthorized" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/cart/items": {
			post: {
				tags: ["Cart"],
				operationId: "addCartItem",
				summary: "Add an item to the cart",
				description: "A cart holds items from one restaurant. Adding an item from another restaurant returns 409 with code RESTAURANT_MISMATCH unless confirmSwitch is true; then the old cart is cleared and the new item added. The same item with the same options is merged.",
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/CartAddBody" },
						},
					},
				},
				responses: {
					"200": {
						description: "Item added",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/CartResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"401": { $ref: "#/components/responses/Unauthorized" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"404": { $ref: "#/components/responses/NotFound" },
					"409": {
						description: "The cart belongs to another restaurant and the switch was not confirmed.",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/RestaurantMismatchResponse" },
							},
						},
					},
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/cart/switch": {
			post: {
				tags: ["Cart"],
				operationId: "switchCartRestaurant",
				summary: "Confirm a restaurant switch",
				description: "Call this only after the customer confirms. It clears the cart and adds the item from the new restaurant.",
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/CartSwitchBody" },
						},
					},
				},
				responses: {
					"200": {
						description: "Cart replaced with the new item",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/CartResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"401": { $ref: "#/components/responses/Unauthorized" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"404": { $ref: "#/components/responses/NotFound" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/cart/items/{id}": {
			patch: {
				tags: ["Cart"],
				operationId: "updateCartItem",
				summary: "Change a cart line",
				description: "Updates the quantity or replaces the selected options. Sending options that would duplicate another line returns 409.",
				parameters: [{ $ref: "#/components/parameters/Id" }],
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/CartUpdateBody" },
						},
					},
				},
				responses: {
					"200": {
						description: "Cart updated",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/CartResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"401": { $ref: "#/components/responses/Unauthorized" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"404": { $ref: "#/components/responses/NotFound" },
					"409": { $ref: "#/components/responses/Conflict" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
			delete: {
				tags: ["Cart"],
				operationId: "deleteCartItem",
				summary: "Remove a cart line",
				parameters: [{ $ref: "#/components/parameters/Id" }],
				responses: {
					"200": {
						description: "Line removed",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/CartResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"401": { $ref: "#/components/responses/Unauthorized" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"404": { $ref: "#/components/responses/NotFound" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},

		// ---------- checkout, orders and payments ----------

		"/api/checkout": {
			post: {
				tags: ["Orders"],
				operationId: "checkout",
				summary: "Place an order and start payment",
				description: "Online payment only. Revalidates availability, options and prices before charging. `PAYMENT_MODE=mock` returns an immediately successful payment and no link; `PAYMENT_MODE=fapshi` returns a hosted Fapshi link. A successful payment moves the order to PLACED; a failed or expired payment cancels it and restores the cart. The `Idempotency-Key` is converted into a stable Fapshi `externalId`, saved before the Fapshi call, and reused on every retry. Retrying with the same key returns `reused: true` and the same order, payment and link.",
				parameters: [{ $ref: "#/components/parameters/IdempotencyKey" }],
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/CheckoutBody" },
						},
					},
				},
				responses: {
					"201": {
						description: "Order created and payment started",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/CheckoutResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"401": { $ref: "#/components/responses/Unauthorized" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"409": {
						description: "An item is unavailable, a price changed, the cart changed during checkout, a different checkout is already waiting for payment, or this checkout attempt already failed. `CHECKOUT_IN_PROGRESS` includes the existing order and payment ids.",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/CheckoutConflictResponse" },
							},
						},
					},
					"500": { $ref: "#/components/responses/ServerError" },
					"502": {
						description: "The payment provider refused the payment, or Resto could not confirm whether Fapshi created it. If the message asks you to retry, send the same `Idempotency-Key`; Resto looks the transaction up by `userId` + `externalId` before creating another one.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
				},
			},
		},
		"/api/orders": {
			get: {
				tags: ["Orders"],
				operationId: "listMyOrders",
				summary: "List my orders",
				description: "Newest first. Use status to filter one state.",
				parameters: [
					{ $ref: "#/components/parameters/Page" },
					{ $ref: "#/components/parameters/Limit" },
					{
						name: "status",
						in: "query",
						schema: {
							type: "string",
							enum: [
								"PENDING_PAYMENT",
								"PLACED",
								"ACCEPTED",
								"PREPARING",
								"READY_FOR_PICKUP",
								"OUT_FOR_DELIVERY",
								"COMPLETED",
								"DELIVERY_FAILED",
								"CANCELLED",
								"REJECTED",
							],
						},
					},
				],
				responses: {
					"200": {
						description: "A page of orders",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/OrderListResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"401": { $ref: "#/components/responses/Unauthorized" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/orders/{id}": {
			get: {
				tags: ["Orders"],
				operationId: "getMyOrder",
				summary: "Track one order",
				description: "Returns the order, its item snapshots, payment, review, refunds and the ordered event timeline.",
				parameters: [{ $ref: "#/components/parameters/Id" }],
				responses: {
					"200": {
						description: "Order detail",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/OrderDetailResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"401": { $ref: "#/components/responses/Unauthorized" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"404": { $ref: "#/components/responses/NotFound" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/orders/{id}/cancel": {
			post: {
				tags: ["Orders"],
				operationId: "cancelMyOrder",
				summary: "Cancel an order",
				description: "Allowed while the order is PENDING_PAYMENT or PLACED. After ACCEPTED, support must help. An unused payment link is expired. Cancelling a PENDING_PAYMENT order puts its items back into the cart when the cart is empty. If an online payment already succeeded, refundPending is true and finance reviews it.",
				parameters: [
					{ $ref: "#/components/parameters/Id" },
					{ $ref: "#/components/parameters/IdempotencyKey" },
				],
				requestBody: {
					required: false,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/CancelOrderBody" },
						},
					},
				},
				responses: {
					"200": {
						description: "Order cancelled",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/CancelOrderResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"401": { $ref: "#/components/responses/Unauthorized" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"404": { $ref: "#/components/responses/NotFound" },
					"409": { $ref: "#/components/responses/Conflict" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/orders/{id}/review": {
			post: {
				tags: ["Orders"],
				operationId: "createOrderReview",
				summary: "Review a completed order",
				description: "Only the customer's own COMPLETED order can be reviewed, and only once.",
				parameters: [{ $ref: "#/components/parameters/Id" }],
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/ReviewBody" },
						},
					},
				},
				responses: {
					"201": {
						description: "Review saved",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/ReviewResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"401": { $ref: "#/components/responses/Unauthorized" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"404": { $ref: "#/components/responses/NotFound" },
					"409": { $ref: "#/components/responses/Conflict" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/payments": {
			get: {
				tags: ["Payments"],
				operationId: "listMyPayments",
				summary: "List my payments",
				parameters: [
					{ $ref: "#/components/parameters/Page" },
					{ $ref: "#/components/parameters/Limit" },
					{
						name: "state",
						in: "query",
						schema: {
							type: "string",
							enum: ["PENDING", "SUCCEEDED", "FAILED", "EXPIRED", "UNKNOWN", "REFUNDED"],
						},
					},
				],
				responses: {
					"200": {
						description: "A page of payments with their order summary",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/PaymentListResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"401": { $ref: "#/components/responses/Unauthorized" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/payments/{id}/receipt": {
			get: {
				tags: ["Payments"],
				operationId: "getMyPaymentReceipt",
				summary: "Get a payment receipt",
				parameters: [{ $ref: "#/components/parameters/Id" }],
				responses: {
					"200": {
						description: "Receipt with the order and its items",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/ReceiptResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"401": { $ref: "#/components/responses/Unauthorized" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"404": { $ref: "#/components/responses/NotFound" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/payments/{id}/verify": {
			post: {
				tags: ["Payments"],
				operationId: "verifyMyPayment",
				summary: "Re-check a pending payment",
				description: "Asks Fapshi for the current state. Use it when the webhook was missed. If the payment has no `providerRef` yet, Resto looks it up by `userId` + `externalId`; this recovers a checkout whose initiate-pay response was lost. Mock payments are already final. If Fapshi reports SUCCESSFUL the order moves to PLACED; FAILED or EXPIRED closes the link, cancels an unpaid order and restores the cart.",
				parameters: [{ $ref: "#/components/parameters/Id" }],
				responses: {
					"200": {
						description: "The current payment and order state",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/PaymentVerifyResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"401": { $ref: "#/components/responses/Unauthorized" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"404": { $ref: "#/components/responses/NotFound" },
					"409": { $ref: "#/components/responses/Conflict" },
					"500": { $ref: "#/components/responses/ServerError" },
					"502": {
						description: "Fapshi could not be reached or returned an unknown state.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
				},
			},
		},

		// ---------- notifications ----------

		"/api/notifications": {
			get: {
				tags: ["Customer"],
				operationId: "listMyNotifications",
				summary: "List my notifications",
				parameters: [
					{ $ref: "#/components/parameters/Page" },
					{ $ref: "#/components/parameters/Limit" },
					{
						name: "unread",
						in: "query",
						schema: { type: "string", enum: ["true", "false"] },
						description: "Set to true to return unread notifications only.",
					},
				],
				responses: {
					"200": {
						description: "A page of notifications and the unread count",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/NotificationListResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"401": { $ref: "#/components/responses/Unauthorized" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/notifications/read-all": {
			post: {
				tags: ["Customer"],
				operationId: "markAllMyNotificationsRead",
				summary: "Mark all notifications as read",
				responses: {
					"200": {
						description: "How many notifications changed",
						content: {
							"application/json": {
								schema: {
									type: "object",
									properties: {
										message: { type: "string" },
										updated: { type: "integer" },
									},
								},
							},
						},
					},
					"401": { $ref: "#/components/responses/Unauthorized" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/notifications/{id}/read": {
			patch: {
				tags: ["Customer"],
				operationId: "markMyNotificationRead",
				summary: "Mark one notification as read",
				parameters: [{ $ref: "#/components/parameters/Id" }],
				responses: {
					"200": {
						description: "Notification marked as read",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/MessageResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"401": { $ref: "#/components/responses/Unauthorized" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"404": { $ref: "#/components/responses/NotFound" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},

		// ---------- support ----------

		"/api/support/contact": {
			get: {
				tags: ["Support"],
				operationId: "getSupportContact",
				summary: "Get support contact details",
				responses: {
					"200": {
						description: "Support phone, email and hours",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/SupportContactResponse" },
							},
						},
					},
					"401": { $ref: "#/components/responses/Unauthorized" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/support": {
			post: {
				tags: ["Support"],
				operationId: "createMySupportTicket",
				summary: "Open a support ticket",
				description: "An order can be attached for context. The order must belong to the customer.",
				parameters: [{ $ref: "#/components/parameters/IdempotencyKey" }],
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/SupportTicketBody" },
						},
					},
				},
				responses: {
					"201": {
						description: "Ticket created",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/SupportTicketResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"401": { $ref: "#/components/responses/Unauthorized" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"404": { $ref: "#/components/responses/NotFound" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
			get: {
				tags: ["Support"],
				operationId: "listMySupportTickets",
				summary: "List my support tickets",
				parameters: [
					{ $ref: "#/components/parameters/Page" },
					{ $ref: "#/components/parameters/Limit" },
					{
						name: "status",
						in: "query",
						schema: { type: "string", enum: ["OPEN", "IN_PROGRESS", "RESOLVED"] },
					},
				],
				responses: {
					"200": {
						description: "A page of tickets",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/SupportTicketListResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"401": { $ref: "#/components/responses/Unauthorized" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/support/{id}": {
			get: {
				tags: ["Support"],
				operationId: "getMySupportTicket",
				summary: "Get one support ticket",
				parameters: [{ $ref: "#/components/parameters/Id" }],
				responses: {
					"200": {
						description: "Ticket detail",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/SupportTicketDetailResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"401": { $ref: "#/components/responses/Unauthorized" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"404": { $ref: "#/components/responses/NotFound" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},

		// ---------- favourites ----------

		"/api/favourites": {
			get: {
				tags: ["Customer"],
				operationId: "listMyFavourites",
				summary: "List my favourites",
				responses: {
					"200": {
						description: "Saved restaurants and menu items",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/FavouritesResponse" },
							},
						},
					},
					"401": { $ref: "#/components/responses/Unauthorized" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
			post: {
				tags: ["Customer"],
				operationId: "addMyFavourite",
				summary: "Save a favourite",
				description: "Send exactly one of restaurantId or menuItemId. Saving the same target twice returns 200 with alreadySaved semantics instead of creating a duplicate.",
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/FavouriteBody" },
						},
					},
				},
				responses: {
					"200": {
						description: "Already saved",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/FavouriteResponse" },
							},
						},
					},
					"201": {
						description: "Favourite created",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/FavouriteResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"401": { $ref: "#/components/responses/Unauthorized" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"404": { $ref: "#/components/responses/NotFound" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
		"/api/favourites/{id}": {
			delete: {
				tags: ["Customer"],
				operationId: "deleteMyFavourite",
				summary: "Remove a favourite",
				parameters: [{ $ref: "#/components/parameters/Id" }],
				responses: {
					"200": {
						description: "Favourite removed",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/MessageResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"401": { $ref: "#/components/responses/Unauthorized" },
					"403": { $ref: "#/components/responses/Forbidden" },
					"404": { $ref: "#/components/responses/NotFound" },
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},

		// ---------- payment webhooks ----------

		"/api/webhooks/fapshi/payment": {
			post: {
				tags: ["Webhooks"],
				operationId: "receiveFapshiWebhook",
				summary: "Receive a Fapshi payment event",
				description: "Public route called by Fapshi. It is authenticated by the static `x-wh-secret` header configured on the Fapshi dashboard, not by a bearer token. Fapshi retries failed deliveries, so unknown transactions are acknowledged with 200 and ignored.",
				security: [],
				parameters: [
					{
						name: "x-wh-secret",
						in: "header",
						required: true,
						schema: { type: "string" },
						description: "The webhook secret set on the Fapshi dashboard.",
					},
				],
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/FapshiWebhookBody" },
						},
					},
				},
				responses: {
					"200": {
						description: "Event accepted (or safely ignored)",
						content: {
							"application/json": {
								schema: { $ref: "#/components/schemas/WebhookResponse" },
							},
						},
					},
					"400": { $ref: "#/components/responses/BadRequest" },
					"401": {
						description: "The x-wh-secret header is missing or wrong.",
						content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
					},
					"500": { $ref: "#/components/responses/ServerError" },
				},
			},
		},
	},
};
