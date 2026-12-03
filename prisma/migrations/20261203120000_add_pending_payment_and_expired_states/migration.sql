-- New order and payment states used by online checkout.
-- This migration is separate so the values are committed before later
-- migrations use them in column defaults.
ALTER TYPE "ordering"."order_status" ADD VALUE 'PENDING_PAYMENT';
ALTER TYPE "payments"."payment_state" ADD VALUE 'EXPIRED';
