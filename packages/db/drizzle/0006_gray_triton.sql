CREATE TABLE "catalog_offers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid,
	"size_id" uuid,
	"piece_id" uuid,
	"percent_basis_points" integer,
	"price_before_gst_paise" bigint,
	"starts_on" date,
	"ends_on" date,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "catalog_offers_product_unique" UNIQUE("product_id"),
	CONSTRAINT "catalog_offers_size_unique" UNIQUE("size_id"),
	CONSTRAINT "catalog_offers_piece_unique" UNIQUE("piece_id"),
	CONSTRAINT "catalog_offers_one_target" CHECK (num_nonnulls("catalog_offers"."product_id", "catalog_offers"."size_id", "catalog_offers"."piece_id") = 1),
	CONSTRAINT "catalog_offers_value_kind" CHECK (("catalog_offers"."percent_basis_points" is null or "catalog_offers"."product_id" is not null) and ("catalog_offers"."price_before_gst_paise" is null or "catalog_offers"."product_id" is null)),
	CONSTRAINT "catalog_offers_percent_range" CHECK ("catalog_offers"."percent_basis_points" between 1 and 9999),
	CONSTRAINT "catalog_offers_price_positive" CHECK ("catalog_offers"."price_before_gst_paise" > 0),
	CONSTRAINT "catalog_offers_dates_order" CHECK ("catalog_offers"."ends_on" >= "catalog_offers"."starts_on")
);
--> statement-breakpoint
ALTER TABLE "catalog_offers" ADD CONSTRAINT "catalog_offers_product_id_catalog_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."catalog_products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_offers" ADD CONSTRAINT "catalog_offers_size_id_catalog_product_sizes_id_fk" FOREIGN KEY ("size_id") REFERENCES "public"."catalog_product_sizes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_offers" ADD CONSTRAINT "catalog_offers_piece_id_catalog_pieces_id_fk" FOREIGN KEY ("piece_id") REFERENCES "public"."catalog_pieces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_offers" ADD CONSTRAINT "catalog_offers_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs" USING btree ("created_at" DESC NULLS LAST,"id" DESC NULLS LAST);