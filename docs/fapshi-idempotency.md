# Fapshi payment idempotency

Fapshi does **not** support idempotency keys, and it does **not** enforce
uniqueness of `externalId` or `userId`. Two `POST /initiate-pay` calls with the
same body create two independent, payable transactions. Resto prevents duplicate
charges itself.

## How Resto makes checkout safe to retry

1. The client sends an `Idempotency-Key` header to `POST /api/checkout`.
2. Resto hashes `${customerId}:${idempotencyKey}` into a stable
   `externalId` (`RST-<40 hex>`). The same key always produces the same
   `externalId`.
3. Resto saves the order and payment row **before** calling Fapshi. The payment
   row stores `externalId` and a short `initiationStartedAt` lock.
4. Resto calls Fapshi `POST /initiate-pay` with `userId = customerId` and the
   stable `externalId`, then saves `providerRef` (the Fapshi `transId`) and the
   hosted link.
5. A retry with the same key finds the payment by `externalId` and reuses the
   stored `providerRef` and link. It never starts a second transaction.

## Lost or uncertain Fapshi response

If Fapshi times out, returns 5xx/429, or returns no link, Resto cannot know
whether a transaction was created. It leaves the order `PENDING_PAYMENT` and
returns **502** asking the client to retry with the same `Idempotency-Key`.

On that retry Resto:

1. Finds the payment by `externalId`.
2. If `providerRef` is missing, calls `GET /transaction/{userId}`.
3. Matches the entry whose `externalId` equals ours.
4. Saves that `transId` and rebuilds the hosted link as
   `https://pay.fapshi.com/<transId>` (the lookup response omits the link).
5. Does **not** call `initiate-pay` again.

Fapshi returns new transactions in `CREATED` immediately, so this recovery
works even when the original response never reached Resto.

## Other guarantees

- Only one `PENDING_PAYMENT` order is allowed per customer. A different
  `Idempotency-Key` while one is pending returns **409 `CHECKOUT_IN_PROGRESS`**
  with the existing `orderId` and `paymentId`.
- The cart version is claimed inside the order transaction, so two concurrent
  checkouts cannot both create an order from the same cart.
- A definitive Fapshi refusal cancels the order and restores the cart.
- An uncertain failure keeps the order pending for safe retry.
- Cancelling an unpaid order calls `/expire-pay` first, then restores the cart
  when it is empty.
- A Fapshi webhook carries `externalId`, so Resto can attach a transaction whose
  `initiate-pay` response was lost.
- `POST /api/payments/{id}/verify` performs the same recovery by `externalId`
  when a webhook was missed.

## Configuration

```dotenv
PAYMENT_MODE=fapshi
FAPSHI_BASE_URL=https://sandbox.fapshi.com
FAPSHI_API_USER=...
FAPSHI_API_KEY=...
FAPSHI_WEBHOOK_SECRET=...
FAPSHI_PAYMENT_LINK_BASE_URL=https://pay.fapshi.com
```

Use `PAYMENT_MODE=mock` for local work; it completes payments locally and never
calls Fapshi.
