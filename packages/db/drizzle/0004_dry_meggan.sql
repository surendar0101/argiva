CREATE TABLE "catalog_pieces" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"size_id" uuid NOT NULL,
	"code" text NOT NULL,
	"weight_centigrams" integer,
	"state" text NOT NULL,
	"line_overrides" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"price_before_gst_paise" bigint,
	"price_final_paise" bigint,
	"price_hand_set" boolean,
	"price_input" jsonb,
	"priced_by" uuid,
	"priced_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"price_version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "catalog_pieces_code_unique" UNIQUE("code"),
	CONSTRAINT "catalog_pieces_price_complete" CHECK (num_nonnulls("catalog_pieces"."price_before_gst_paise", "catalog_pieces"."price_final_paise", "catalog_pieces"."price_hand_set", "catalog_pieces"."price_input") in (0, 4))
);
--> statement-breakpoint
CREATE TABLE "catalog_product_occasions" (
	"product_id" uuid NOT NULL,
	"occasion_id" uuid NOT NULL,
	CONSTRAINT "catalog_product_occasions_product_id_occasion_id_pk" PRIMARY KEY("product_id","occasion_id")
);
--> statement-breakpoint
CREATE TABLE "catalog_product_sizes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"size_value_id" uuid,
	"quantity" integer DEFAULT 0 NOT NULL,
	"weight_centigrams" integer,
	"price_before_gst_paise" bigint,
	"price_final_paise" bigint,
	"price_hand_set" boolean,
	"price_input" jsonb,
	"priced_by" uuid,
	"priced_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"price_version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "catalog_product_sizes_product_value_unique" UNIQUE NULLS NOT DISTINCT("product_id","size_value_id"),
	CONSTRAINT "catalog_product_sizes_id_product_unique" UNIQUE("id","product_id"),
	CONSTRAINT "catalog_product_sizes_quantity_not_negative" CHECK ("catalog_product_sizes"."quantity" >= 0),
	CONSTRAINT "catalog_product_sizes_price_complete" CHECK (num_nonnulls("catalog_product_sizes"."price_before_gst_paise", "catalog_product_sizes"."price_final_paise", "catalog_product_sizes"."price_hand_set", "catalog_product_sizes"."price_input") in (0, 4))
);
--> statement-breakpoint
CREATE TABLE "catalog_product_styles" (
	"product_id" uuid NOT NULL,
	"style_id" uuid NOT NULL,
	CONSTRAINT "catalog_product_styles_product_id_style_id_pk" PRIMARY KEY("product_id","style_id")
);
--> statement-breakpoint
CREATE TABLE "catalog_products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"category_id" uuid NOT NULL,
	"state" text DEFAULT 'draft' NOT NULL,
	"tracking" text NOT NULL,
	"method" text NOT NULL,
	"silver_category_id" uuid,
	"purity" text,
	"purity_verified" boolean,
	"finish" text,
	"size_list_id" uuid,
	"description" text,
	"care_instructions" text,
	"return_eligibility" text,
	"dimensions" text,
	"shipping_weight_centigrams" integer,
	"package_note" text,
	"search_title" text,
	"search_description" text,
	"sold_as_pair" boolean DEFAULT false NOT NULL,
	"shown_fields" jsonb DEFAULT '{"weight":false,"perPair":false,"breakdownLineIds":[]}'::jsonb NOT NULL,
	"line_overrides" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"low_stock_limit" integer,
	"next_piece_number" integer DEFAULT 1 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "catalog_products_code_unique" UNIQUE("code"),
	CONSTRAINT "catalog_products_calculator_silver" CHECK ("catalog_products"."method" <> 'calculator' or "catalog_products"."silver_category_id" is not null),
	CONSTRAINT "catalog_products_piece_rate_silver" CHECK ("catalog_products"."method" <> 'piece_rate' or ("catalog_products"."purity" is not null and "catalog_products"."finish" is not null))
);
--> statement-breakpoint
CREATE TABLE "occasions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"retired" boolean DEFAULT false NOT NULL,
	CONSTRAINT "occasions_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "size_lists" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "size_lists_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "size_values" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"list_id" uuid NOT NULL,
	"label" text NOT NULL,
	"position" integer NOT NULL,
	"retired" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stock_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"low_stock_limit" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "stock_settings_single_row" CHECK ("stock_settings"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "styles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"retired" boolean DEFAULT false NOT NULL,
	CONSTRAINT "styles_name_unique" UNIQUE("name")
);
--> statement-breakpoint
ALTER TABLE "catalog_pieces" ADD CONSTRAINT "catalog_pieces_product_id_catalog_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."catalog_products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_pieces" ADD CONSTRAINT "catalog_pieces_priced_by_users_id_fk" FOREIGN KEY ("priced_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_pieces" ADD CONSTRAINT "catalog_pieces_size_product_fk" FOREIGN KEY ("size_id","product_id") REFERENCES "public"."catalog_product_sizes"("id","product_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_product_occasions" ADD CONSTRAINT "catalog_product_occasions_product_id_catalog_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."catalog_products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_product_occasions" ADD CONSTRAINT "catalog_product_occasions_occasion_id_occasions_id_fk" FOREIGN KEY ("occasion_id") REFERENCES "public"."occasions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_product_sizes" ADD CONSTRAINT "catalog_product_sizes_product_id_catalog_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."catalog_products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_product_sizes" ADD CONSTRAINT "catalog_product_sizes_size_value_id_size_values_id_fk" FOREIGN KEY ("size_value_id") REFERENCES "public"."size_values"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_product_sizes" ADD CONSTRAINT "catalog_product_sizes_priced_by_users_id_fk" FOREIGN KEY ("priced_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_product_styles" ADD CONSTRAINT "catalog_product_styles_product_id_catalog_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."catalog_products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_product_styles" ADD CONSTRAINT "catalog_product_styles_style_id_styles_id_fk" FOREIGN KEY ("style_id") REFERENCES "public"."styles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_products" ADD CONSTRAINT "catalog_products_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_products" ADD CONSTRAINT "catalog_products_silver_category_id_silver_categories_id_fk" FOREIGN KEY ("silver_category_id") REFERENCES "public"."silver_categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_products" ADD CONSTRAINT "catalog_products_size_list_id_size_lists_id_fk" FOREIGN KEY ("size_list_id") REFERENCES "public"."size_lists"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "size_values" ADD CONSTRAINT "size_values_list_id_size_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."size_lists"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "catalog_pieces_product_id_idx" ON "catalog_pieces" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "catalog_pieces_size_id_idx" ON "catalog_pieces" USING btree ("size_id");--> statement-breakpoint
CREATE UNIQUE INDEX "size_values_list_label_unique" ON "size_values" USING btree ("list_id","label");