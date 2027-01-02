CREATE TABLE IF NOT EXISTS "focus_video_backgrounds" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "preset_key" text,
  "is_preset" boolean DEFAULT false NOT NULL,
  "platform" text NOT NULL,
  "canonical_key" text NOT NULL,
  "source_url" text NOT NULL,
  "raw_input" text,
  "title" text NOT NULL,
  "author" text,
  "cover_url" text,
  "duration_sec" integer,
  "video_stream_url" text,
  "audio_stream_url" text,
  "stream_quality" text,
  "stream_expires_at" timestamp with time zone,
  "last_parsed_at" timestamp with time zone,
  "last_used_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "focus_video_bg_preset_key_idx" ON "focus_video_backgrounds" USING btree ("preset_key");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "focus_video_bg_preset_canonical_idx" ON "focus_video_backgrounds" USING btree ("is_preset","canonical_key");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "focus_video_bg_created_idx" ON "focus_video_backgrounds" USING btree ("is_preset","created_at");
