-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "cart";

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "notifications";

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "support";

-- CreateEnum
CREATE TYPE "ordering"."fulfilment_method" AS ENUM ('PICKUP', 'DELIVERY');

-- CreateEnum
CREATE TYPE "support"."support_ticket_status" AS ENUM ('OPEN', 'IN_PROGRESS', 'RESOLVED');

-- CreateEnum
CREATE TYPE "support"."support_ticket_category" AS ENUM ('ACCOUNT', 'ORDER', 'PAYMENT', 'DELIVERY', 'OTHER');

-- CreateEnum
CREATE TYPE "notifications"."notification_type" AS ENUM ('ORDER', 'ORDER_STATUS', 'PAYMENT', 'CANCELLATION', 'REFUND', 'ACCOUNT');



-- AlterTable
ALTER TABLE "catalog"."menu_items" ADD COLUMN     "category" TEXT,
ADD COLUMN     "description" TEXT,
ADD COLUMN     "image_url" TEXT;

-- AlterTable
ALTER TABLE "catalog"."restaurants" ADD COLUMN     "delivery_fee_fcfa" INTEGER,
ADD COLUMN     "delivery_radius_km" DOUBLE PRECISION,
ADD COLUMN     "description" TEXT,
ADD COLUMN     "image_url" TEXT,
ADD COLUMN     "min_order_fcfa" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "offers_delivery" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "offers_pickup" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "ordering"."orders" ADD COLUMN     "address_snapshot" TEXT,
ADD COLUMN     "cancellation_reason" TEXT,
ADD COLUMN     "customer_note" TEXT,
ADD COLUMN     "delivery_fee_fcfa" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "discount_fcfa" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "fulfilment_method" "ordering"."fulfilment_method" NOT NULL DEFAULT 'DELIVERY',
ADD COLUMN     "service_fee_fcfa" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "subtotal_fcfa" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "tax_fcfa" INTEGER NOT NULL DEFAULT 0,
ALTER COLUMN "status" SET DEFAULT 'PENDING_PAYMENT';

-- AlterTable
ALTER TABLE "payments"."payments" ADD COLUMN     "expires_at" TIMESTAMPTZ(6),
ADD COLUMN     "failure_reason" TEXT,
ADD COLUMN     "payment_link" TEXT;

-- CreateTable
CREATE TABLE "cart"."carts" (
    "id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "restaurant_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "carts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cart"."cart_items" (
    "id" UUID NOT NULL,
    "cart_id" UUID NOT NULL,
    "menu_item_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "unit_price_fcfa" INTEGER NOT NULL,
    "options_key" TEXT NOT NULL DEFAULT '',
    "options_snapshot" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cart_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cart"."cart_item_options" (
    "id" UUID NOT NULL,
    "cart_item_id" UUID NOT NULL,
    "option_id" UUID NOT NULL,
    "price_delta_fcfa" INTEGER NOT NULL,

    CONSTRAINT "cart_item_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "catalog"."menu_item_option_groups" (
    "id" UUID NOT NULL,
    "menu_item_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "required" BOOLEAN NOT NULL DEFAULT false,
    "min_select" INTEGER NOT NULL DEFAULT 0,
    "max_select" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "menu_item_option_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "catalog"."menu_item_options" (
    "id" UUID NOT NULL,
    "group_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "price_delta_fcfa" INTEGER NOT NULL DEFAULT 0,
    "is_available" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "menu_item_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ordering"."addresses" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "label" TEXT,
    "recipient_name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "street" TEXT NOT NULL,
    "city" TEXT NOT NULL DEFAULT 'Buea',
    "landmark_note" TEXT NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "addresses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ordering"."order_items" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "menu_item_id" UUID,
    "name" TEXT NOT NULL,
    "unit_price_fcfa" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "options_snapshot" TEXT,
    "line_total_fcfa" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support"."reviews" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "restaurant_id" UUID NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support"."favourites" (
    "id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "restaurant_id" UUID,
    "menu_item_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "favourites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support"."support_tickets" (
    "id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "order_id" UUID,
    "category" "support"."support_ticket_category" NOT NULL,
    "subject" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "status" "support"."support_ticket_status" NOT NULL DEFAULT 'OPEN',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "support_tickets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications"."notifications" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "type" "notifications"."notification_type" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "order_id" UUID,
    "read_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "carts_customer_id_key" ON "cart"."carts"("customer_id");

-- CreateIndex
CREATE INDEX "cart_items_menu_item_id_idx" ON "cart"."cart_items"("menu_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "cart_items_cart_id_menu_item_id_options_key_key" ON "cart"."cart_items"("cart_id", "menu_item_id", "options_key");

-- CreateIndex
CREATE UNIQUE INDEX "cart_item_options_cart_item_id_option_id_key" ON "cart"."cart_item_options"("cart_item_id", "option_id");

-- CreateIndex
CREATE INDEX "menu_item_option_groups_menu_item_id_idx" ON "catalog"."menu_item_option_groups"("menu_item_id");

-- CreateIndex
CREATE INDEX "menu_item_options_group_id_idx" ON "catalog"."menu_item_options"("group_id");

-- CreateIndex
CREATE INDEX "addresses_user_id_idx" ON "ordering"."addresses"("user_id");

-- CreateIndex
CREATE INDEX "order_items_order_id_idx" ON "ordering"."order_items"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "reviews_order_id_key" ON "support"."reviews"("order_id");

-- CreateIndex
CREATE INDEX "reviews_restaurant_id_created_at_idx" ON "support"."reviews"("restaurant_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "favourites_customer_id_restaurant_id_key" ON "support"."favourites"("customer_id", "restaurant_id");

-- CreateIndex
CREATE UNIQUE INDEX "favourites_customer_id_menu_item_id_key" ON "support"."favourites"("customer_id", "menu_item_id");

-- CreateIndex
CREATE INDEX "support_tickets_customer_id_created_at_idx" ON "support"."support_tickets"("customer_id", "created_at");

-- CreateIndex
CREATE INDEX "notifications_user_id_created_at_idx" ON "notifications"."notifications"("user_id", "created_at");

-- AddForeignKey
ALTER TABLE "cart"."carts" ADD CONSTRAINT "carts_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "identity"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cart"."carts" ADD CONSTRAINT "carts_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "catalog"."restaurants"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cart"."cart_items" ADD CONSTRAINT "cart_items_cart_id_fkey" FOREIGN KEY ("cart_id") REFERENCES "cart"."carts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cart"."cart_items" ADD CONSTRAINT "cart_items_menu_item_id_fkey" FOREIGN KEY ("menu_item_id") REFERENCES "catalog"."menu_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cart"."cart_item_options" ADD CONSTRAINT "cart_item_options_cart_item_id_fkey" FOREIGN KEY ("cart_item_id") REFERENCES "cart"."cart_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cart"."cart_item_options" ADD CONSTRAINT "cart_item_options_option_id_fkey" FOREIGN KEY ("option_id") REFERENCES "catalog"."menu_item_options"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "catalog"."menu_item_option_groups" ADD CONSTRAINT "menu_item_option_groups_menu_item_id_fkey" FOREIGN KEY ("menu_item_id") REFERENCES "catalog"."menu_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "catalog"."menu_item_options" ADD CONSTRAINT "menu_item_options_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "catalog"."menu_item_option_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ordering"."addresses" ADD CONSTRAINT "addresses_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "identity"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ordering"."order_items" ADD CONSTRAINT "order_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "ordering"."orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ordering"."order_items" ADD CONSTRAINT "order_items_menu_item_id_fkey" FOREIGN KEY ("menu_item_id") REFERENCES "catalog"."menu_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support"."reviews" ADD CONSTRAINT "reviews_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "ordering"."orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support"."reviews" ADD CONSTRAINT "reviews_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "identity"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support"."reviews" ADD CONSTRAINT "reviews_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "catalog"."restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support"."favourites" ADD CONSTRAINT "favourites_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "identity"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support"."favourites" ADD CONSTRAINT "favourites_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "catalog"."restaurants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support"."favourites" ADD CONSTRAINT "favourites_menu_item_id_fkey" FOREIGN KEY ("menu_item_id") REFERENCES "catalog"."menu_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support"."support_tickets" ADD CONSTRAINT "support_tickets_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "identity"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support"."support_tickets" ADD CONSTRAINT "support_tickets_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "ordering"."orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications"."notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "identity"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications"."notifications" ADD CONSTRAINT "notifications_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "ordering"."orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;
-- Backfill existing demo orders so the total check below can be added safely.
UPDATE "ordering"."orders"
SET "subtotal_fcfa" = "total_fcfa"
WHERE "subtotal_fcfa" = 0 AND "total_fcfa" > 0;

-- A customer can find an order quickly in their history.
CREATE INDEX "orders_customer_id_placed_at_idx"
  ON "ordering"."orders"("customer_id", "placed_at" DESC);

-- Webhook lookups use the provider transaction id.
CREATE UNIQUE INDEX "payments_provider_ref_key"
  ON "payments"."payments"("provider_ref")
  WHERE "provider_ref" IS NOT NULL;

-- Money and quantity invariants are enforced by the database too.
ALTER TABLE "ordering"."addresses"
  ADD CONSTRAINT "addresses_landmark_note_not_blank"
  CHECK (length(btrim("landmark_note")) > 0);

ALTER TABLE "cart"."cart_items"
  ADD CONSTRAINT "cart_items_quantity_positive" CHECK ("quantity" >= 1),
  ADD CONSTRAINT "cart_items_unit_price_non_negative" CHECK ("unit_price_fcfa" >= 0);

ALTER TABLE "cart"."cart_item_options"
  ADD CONSTRAINT "cart_item_options_price_delta_non_negative"
  CHECK ("price_delta_fcfa" >= 0);

ALTER TABLE "catalog"."menu_item_option_groups"
  ADD CONSTRAINT "menu_item_option_groups_selection_valid"
  CHECK ("min_select" >= 0 AND "max_select" >= 1 AND "min_select" <= "max_select");

ALTER TABLE "catalog"."menu_item_options"
  ADD CONSTRAINT "menu_item_options_price_delta_non_negative"
  CHECK ("price_delta_fcfa" >= 0);

ALTER TABLE "ordering"."order_items"
  ADD CONSTRAINT "order_items_quantity_positive" CHECK ("quantity" >= 1),
  ADD CONSTRAINT "order_items_line_total_matches"
  CHECK ("line_total_fcfa" = "unit_price_fcfa" * "quantity");

ALTER TABLE "ordering"."orders"
  ADD CONSTRAINT "orders_money_non_negative"
  CHECK (
    "subtotal_fcfa" >= 0 AND
    "delivery_fee_fcfa" >= 0 AND
    "service_fee_fcfa" >= 0 AND
    "tax_fcfa" >= 0 AND
    "discount_fcfa" >= 0 AND
    "total_fcfa" >= 0
  ),
  ADD CONSTRAINT "orders_total_matches_parts"
  CHECK (
    "total_fcfa" =
    "subtotal_fcfa" + "delivery_fee_fcfa" + "service_fee_fcfa" + "tax_fcfa" - "discount_fcfa"
  );

ALTER TABLE "support"."reviews"
  ADD CONSTRAINT "reviews_rating_range" CHECK ("rating" BETWEEN 1 AND 5);

ALTER TABLE "support"."favourites"
  ADD CONSTRAINT "favourites_exactly_one_target"
  CHECK (
    (("restaurant_id" IS NOT NULL)::int + ("menu_item_id" IS NOT NULL)::int) = 1
  );
