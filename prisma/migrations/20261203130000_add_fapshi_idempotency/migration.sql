-- Fapshi has no idempotency keys and does not enforce externalId uniqueness.
-- Resto stores the externalId it sends before calling Fapshi, and a short lock
-- so a retried checkout reuses the same transaction instead of creating a new one.
ALTER TABLE "payments"."payments"
ADD COLUMN "external_id" TEXT,
ADD COLUMN "initiation_started_at" TIMESTAMPTZ(6);

-- A retry with the same Idempotency-Key must find the same payment.
CREATE UNIQUE INDEX "payments_external_id_key"
  ON "payments"."payments"("external_id");
