DO $$ BEGIN
  CREATE TYPE "public"."goal_status" AS ENUM('active', 'completed', 'paused', 'archived');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."project_status" AS ENUM('planned', 'active', 'on_hold', 'completed', 'archived');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."review_period_type" AS ENUM('weekly', 'monthly', 'quarterly', 'yearly');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "focus_areas" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "name" text NOT NULL,
  "description" text,
  "color" text DEFAULT '#007AFF' NOT NULL,
  "icon" text,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "archived" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "focus_areas_archived_order_idx" ON "focus_areas" USING btree ("archived", "sort_order");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "goals" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "area_id" uuid REFERENCES "public"."focus_areas"("id") ON DELETE SET NULL,
  "title" text NOT NULL,
  "description" text,
  "status" "goal_status" DEFAULT 'active' NOT NULL,
  "timeframe" text,
  "start_date" date,
  "target_date" date,
  "progress" integer DEFAULT 0 NOT NULL,
  "completed_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "goals_status_area_idx" ON "goals" USING btree ("status", "area_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "goals_target_date_idx" ON "goals" USING btree ("target_date");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "key_results" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "goal_id" uuid NOT NULL REFERENCES "public"."goals"("id") ON DELETE CASCADE,
  "title" text NOT NULL,
  "start_value" numeric(12, 2) DEFAULT '0' NOT NULL,
  "current_value" numeric(12, 2) DEFAULT '0' NOT NULL,
  "target_value" numeric(12, 2) DEFAULT '100' NOT NULL,
  "unit" text DEFAULT '%' NOT NULL,
  "weight" integer DEFAULT 1 NOT NULL,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "key_results_goal_idx" ON "key_results" USING btree ("goal_id", "sort_order");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "projects" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "area_id" uuid REFERENCES "public"."focus_areas"("id") ON DELETE SET NULL,
  "goal_id" uuid REFERENCES "public"."goals"("id") ON DELETE SET NULL,
  "title" text NOT NULL,
  "description" text,
  "status" "project_status" DEFAULT 'active' NOT NULL,
  "color" text DEFAULT '#007AFF' NOT NULL,
  "start_date" date,
  "due_date" date,
  "completed_at" timestamp with time zone,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "projects_status_order_idx" ON "projects" USING btree ("status", "sort_order");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "projects_goal_idx" ON "projects" USING btree ("goal_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "projects_area_idx" ON "projects" USING btree ("area_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "habits" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "area_id" uuid REFERENCES "public"."focus_areas"("id") ON DELETE SET NULL,
  "title" text NOT NULL,
  "description" text,
  "frequency_type" text DEFAULT 'daily' NOT NULL,
  "target_per_period" integer DEFAULT 1 NOT NULL,
  "target_days" integer[] DEFAULT '{}'::integer[] NOT NULL,
  "unit" text,
  "color" text DEFAULT '#34C759' NOT NULL,
  "icon" text,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "archived" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "habits_archived_order_idx" ON "habits" USING btree ("archived", "sort_order");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "habit_logs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "habit_id" uuid NOT NULL REFERENCES "public"."habits"("id") ON DELETE CASCADE,
  "log_date" date NOT NULL,
  "count" integer DEFAULT 1 NOT NULL,
  "note" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "habit_logs_habit_date_idx" ON "habit_logs" USING btree ("habit_id", "log_date");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "habit_logs_date_idx" ON "habit_logs" USING btree ("log_date");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "periodic_reviews" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "period_type" "review_period_type" NOT NULL,
  "period_key" text NOT NULL,
  "start_date" date NOT NULL,
  "end_date" date NOT NULL,
  "title" text NOT NULL,
  "highlights" text,
  "challenges" text,
  "next_focus" text,
  "summary_md" text DEFAULT '' NOT NULL,
  "metrics_snapshot" jsonb,
  "rating" integer,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "periodic_reviews_period_key_idx" ON "periodic_reviews" USING btree ("period_type", "period_key");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "periodic_reviews_dates_idx" ON "periodic_reviews" USING btree ("period_type", "start_date");
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "tasks" ADD CONSTRAINT "tasks_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE SET NULL;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "tasks" ADD CONSTRAINT "tasks_goal_id_fkey" FOREIGN KEY ("goal_id") REFERENCES "public"."goals"("id") ON DELETE SET NULL;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tasks_goal_idx" ON "tasks" USING btree ("goal_id");
