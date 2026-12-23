CREATE TABLE "admin_once" (
	"token" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"action" text NOT NULL,
	"answer" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "catalog_products" ADD COLUMN "updated_by" uuid;--> statement-breakpoint
ALTER TABLE "catalog_products" ADD COLUMN "archived_from" text;--> statement-breakpoint
ALTER TABLE "catalog_products" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "admin_once_created_at_idx" ON "admin_once" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "catalog_products_name_trgm_idx" ON "catalog_products" USING gin (lower("name") gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "catalog_products_code_trgm_idx" ON "catalog_products" USING gin (lower("code") gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "catalog_products_updated_at_idx" ON "catalog_products" USING btree ("updated_at" DESC NULLS FIRST,"id" DESC NULLS FIRST);