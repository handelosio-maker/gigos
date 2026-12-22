CREATE TABLE "license_keys" (
	"key" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"company" text,
	"vat_id" text,
	"stripe_customer_id" text NOT NULL,
	"stripe_subscription_id" text NOT NULL,
	"status" text NOT NULL,
	"renews_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "license_keys_stripe_subscription_id_unique" UNIQUE("stripe_subscription_id")
);
