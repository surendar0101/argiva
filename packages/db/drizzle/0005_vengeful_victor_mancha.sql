CREATE TABLE "catalog_photo_uploads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"piece_id" uuid,
	"key" text NOT NULL,
	"content_type" text NOT NULL,
	"bytes" integer NOT NULL,
	"created_by" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"replaces_photo_id" uuid,
	CONSTRAINT "catalog_photo_uploads_key_unique" UNIQUE("key"),
	CONSTRAINT "catalog_photo_uploads_bytes_positive" CHECK ("catalog_photo_uploads"."bytes" > 0)
);
--> statement-breakpoint
CREATE TABLE "catalog_photos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"piece_id" uuid,
	"position" integer NOT NULL,
	"key_prefix" text NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"alt" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "catalog_photos_key_prefix_unique" UNIQUE("key_prefix"),
	CONSTRAINT "catalog_photos_id_product_unique" UNIQUE("id","product_id"),
	CONSTRAINT "catalog_photos_position_not_negative" CHECK ("catalog_photos"."position" >= 0),
	CONSTRAINT "catalog_photos_size_positive" CHECK ("catalog_photos"."width" > 0 and "catalog_photos"."height" > 0)
);
--> statement-breakpoint
ALTER TABLE "catalog_products" ADD COLUMN "published_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "catalog_products" ADD COLUMN "published_by" uuid;--> statement-breakpoint
ALTER TABLE "catalog_photo_uploads" ADD CONSTRAINT "catalog_photo_uploads_product_id_catalog_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."catalog_products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_photo_uploads" ADD CONSTRAINT "catalog_photo_uploads_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_pieces" ADD CONSTRAINT "catalog_pieces_id_product_unique" UNIQUE("id","product_id");--> statement-breakpoint
ALTER TABLE "catalog_photo_uploads" ADD CONSTRAINT "catalog_photo_uploads_piece_product_fk" FOREIGN KEY ("piece_id","product_id") REFERENCES "public"."catalog_pieces"("id","product_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_photo_uploads" ADD CONSTRAINT "catalog_photo_uploads_replaces_product_fk" FOREIGN KEY ("replaces_photo_id","product_id") REFERENCES "public"."catalog_photos"("id","product_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_photos" ADD CONSTRAINT "catalog_photos_product_id_catalog_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."catalog_products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_photos" ADD CONSTRAINT "catalog_photos_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_photos" ADD CONSTRAINT "catalog_photos_piece_product_fk" FOREIGN KEY ("piece_id","product_id") REFERENCES "public"."catalog_pieces"("id","product_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "catalog_photo_uploads_product_piece_idx" ON "catalog_photo_uploads" USING btree ("product_id","piece_id");--> statement-breakpoint
CREATE INDEX "catalog_photo_uploads_expires_at_idx" ON "catalog_photo_uploads" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "catalog_photos_product_piece_position_idx" ON "catalog_photos" USING btree ("product_id","piece_id","position");--> statement-breakpoint
ALTER TABLE "catalog_products" ADD CONSTRAINT "catalog_products_published_by_users_id_fk" FOREIGN KEY ("published_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;