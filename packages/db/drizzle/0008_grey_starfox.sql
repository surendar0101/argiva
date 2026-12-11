CREATE TABLE "shop_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"whatsapp_enabled" boolean DEFAULT false NOT NULL,
	"whatsapp_number" text,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "shop_settings_single_row" CHECK ("shop_settings"."id" = 1),
	CONSTRAINT "shop_settings_whatsapp_needs_number" CHECK ("shop_settings"."whatsapp_enabled" = false OR "shop_settings"."whatsapp_number" IS NOT NULL)
);
