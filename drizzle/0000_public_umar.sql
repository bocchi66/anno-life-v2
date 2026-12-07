CREATE TYPE "public"."entry_source" AS ENUM('manual', 'steam_import', 'bangumi_import', 'csv_import');--> statement-breakpoint
CREATE TYPE "public"."entry_status" AS ENUM('wishlist', 'planned', 'in_progress', 'completed', 'on_hold', 'dropped');--> statement-breakpoint
CREATE TYPE "public"."game_completion" AS ENUM('none', 'main', 'main_extra', 'completionist');--> statement-breakpoint
CREATE TYPE "public"."log_kind" AS ENUM('watch', 'episode_watch', 'read_session', 'status_change', 'note');--> statement-breakpoint
CREATE TYPE "public"."media_type" AS ENUM('game', 'movie', 'tv', 'documentary', 'anime_series', 'anime_movie', 'book');--> statement-breakpoint
CREATE TYPE "public"."provider" AS ENUM('steam', 'igdb', 'rawg', 'tmdb', 'bangumi', 'anilist', 'openlibrary', 'googlebooks', 'imdb', 'isbn13', 'manual');--> statement-breakpoint
CREATE TABLE "book_details" (
	"item_id" uuid PRIMARY KEY NOT NULL,
	"isbn10" text,
	"isbn13" text,
	"publisher" text,
	"page_count" integer,
	"format" text,
	"series" text,
	"series_index" numeric(6, 2)
);
--> statement-breakpoint
CREATE TABLE "collection_entries" (
	"collection_id" uuid NOT NULL,
	"entry_id" uuid NOT NULL,
	"ordering" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "collection_entries_collection_id_entry_id_pk" PRIMARY KEY("collection_id","entry_id")
);
--> statement-breakpoint
CREATE TABLE "collections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"item_id" uuid NOT NULL,
	"status" "entry_status" DEFAULT 'planned' NOT NULL,
	"rating" numeric(3, 1),
	"progress" integer,
	"progress_total" integer,
	"total_time_min" integer,
	"started_at" date,
	"finished_at" date,
	"completion" "game_completion" DEFAULT 'none' NOT NULL,
	"platform" text,
	"favorite" boolean DEFAULT false NOT NULL,
	"private_note" text,
	"source" "entry_source" DEFAULT 'manual' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "entry_tags" (
	"entry_id" uuid NOT NULL,
	"tag_id" uuid NOT NULL,
	CONSTRAINT "entry_tags_entry_id_tag_id_pk" PRIMARY KEY("entry_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "external_ids" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"item_id" uuid NOT NULL,
	"provider" "provider" NOT NULL,
	"external_id" text NOT NULL,
	"url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "game_details" (
	"item_id" uuid PRIMARY KEY NOT NULL,
	"platforms" text[] DEFAULT '{}'::text[] NOT NULL,
	"developers" text[] DEFAULT '{}'::text[] NOT NULL,
	"publishers" text[] DEFAULT '{}'::text[] NOT NULL,
	"steam_appid" integer,
	"achievements_total" integer,
	"achievements_unlocked" integer,
	"hltb_main_hours" numeric(6, 1)
);
--> statement-breakpoint
CREATE TABLE "item_persons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"item_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"role" text NOT NULL,
	"character" text,
	"ordering" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"type" "media_type" NOT NULL,
	"title" text NOT NULL,
	"original_title" text,
	"aliases" text[] DEFAULT '{}'::text[] NOT NULL,
	"cover_url" text,
	"cover_local" text,
	"backdrop_url" text,
	"summary" text,
	"release_date" date,
	"year" integer,
	"genres" text[] DEFAULT '{}'::text[] NOT NULL,
	"countries" text[] DEFAULT '{}'::text[] NOT NULL,
	"languages" text[] DEFAULT '{}'::text[] NOT NULL,
	"external_rating" jsonb,
	"metadata" jsonb,
	"metadata_updated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "linked_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" text NOT NULL,
	"external_user_id" text NOT NULL,
	"display_name" text,
	"avatar_url" text,
	"settings" jsonb,
	"last_synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "linked_accounts_provider_unique" UNIQUE("provider")
);
--> statement-breakpoint
CREATE TABLE "logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entry_id" uuid NOT NULL,
	"kind" "log_kind" NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"duration_min" integer,
	"progress_from" integer,
	"progress_to" integer,
	"content" text,
	"meta" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "persons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"original_name" text,
	"image_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "provider_cache" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" text NOT NULL,
	"request_key" text NOT NULL,
	"response" jsonb,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entry_id" uuid NOT NULL,
	"title" text,
	"body" text NOT NULL,
	"rating_snapshot" numeric(3, 1),
	"spoiler" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sync_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"stats" jsonb,
	"error" text,
	"log" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"color" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tags_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "video_details" (
	"item_id" uuid PRIMARY KEY NOT NULL,
	"runtime_min" integer,
	"seasons_count" integer,
	"episodes_count" integer,
	"status" text,
	"studio" text[] DEFAULT '{}'::text[] NOT NULL,
	"network" text[] DEFAULT '{}'::text[] NOT NULL,
	"season_year" integer,
	"season" text
);
--> statement-breakpoint
ALTER TABLE "book_details" ADD CONSTRAINT "book_details_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collection_entries" ADD CONSTRAINT "collection_entries_collection_id_collections_id_fk" FOREIGN KEY ("collection_id") REFERENCES "public"."collections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collection_entries" ADD CONSTRAINT "collection_entries_entry_id_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entries" ADD CONSTRAINT "entries_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entry_tags" ADD CONSTRAINT "entry_tags_entry_id_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entry_tags" ADD CONSTRAINT "entry_tags_tag_id_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "external_ids" ADD CONSTRAINT "external_ids_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_details" ADD CONSTRAINT "game_details_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_persons" ADD CONSTRAINT "item_persons_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_persons" ADD CONSTRAINT "item_persons_person_id_persons_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."persons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "logs" ADD CONSTRAINT "logs_entry_id_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_entry_id_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_details" ADD CONSTRAINT "video_details_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "entries_item_unique" ON "entries" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX "entries_status_idx" ON "entries" USING btree ("status");--> statement-breakpoint
CREATE INDEX "entries_updated_idx" ON "entries" USING btree ("updated_at");--> statement-breakpoint
CREATE UNIQUE INDEX "external_ids_provider_external_idx" ON "external_ids" USING btree ("provider","external_id");--> statement-breakpoint
CREATE INDEX "external_ids_item_idx" ON "external_ids" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX "item_persons_item_idx" ON "item_persons" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX "items_type_year_idx" ON "items" USING btree ("type","year");--> statement-breakpoint
CREATE INDEX "items_title_idx" ON "items" USING btree ("title");--> statement-breakpoint
CREATE INDEX "logs_entry_idx" ON "logs" USING btree ("entry_id");--> statement-breakpoint
CREATE INDEX "logs_occurred_idx" ON "logs" USING btree ("occurred_at");--> statement-breakpoint
CREATE UNIQUE INDEX "provider_cache_key_idx" ON "provider_cache" USING btree ("provider","request_key");--> statement-breakpoint
CREATE INDEX "reviews_entry_idx" ON "reviews" USING btree ("entry_id");--> statement-breakpoint
CREATE INDEX "sync_runs_created_idx" ON "sync_runs" USING btree ("created_at");