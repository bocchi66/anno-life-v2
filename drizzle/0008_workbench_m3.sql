DO $$ BEGIN
  CREATE TYPE "public"."finance_tx_type" AS ENUM('expense', 'income', 'transfer');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."asset_kind" AS ENUM('long_term', 'short_term');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."asset_status" AS ENUM('in_use', 'idle', 'retired', 'sold');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."focus_session_status" AS ENUM('completed', 'aborted');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "finance_transactions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tx_type" "finance_tx_type" DEFAULT 'expense' NOT NULL,
  "amount_cents" integer NOT NULL,
  "currency" text DEFAULT 'CNY' NOT NULL,
  "category" text DEFAULT '其他' NOT NULL,
  "account_name" text DEFAULT '默认账户' NOT NULL,
  "counterparty" text,
  "note" text,
  "occurred_on" date NOT NULL,
  "occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
  "source" text DEFAULT 'manual' NOT NULL,
  "import_hash" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "finance_tx_import_hash_idx" ON "finance_transactions" USING btree ("import_hash");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "finance_tx_date_type_idx" ON "finance_transactions" USING btree ("occurred_on", "tx_type");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "finance_tx_category_idx" ON "finance_transactions" USING btree ("category");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "finance_budgets" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "period_key" text NOT NULL,
  "category" text NOT NULL,
  "limit_cents" integer NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "finance_budgets_period_cat_idx" ON "finance_budgets" USING btree ("period_key", "category");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "assets" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "name" text NOT NULL,
  "kind" "asset_kind" DEFAULT 'long_term' NOT NULL,
  "status" "asset_status" DEFAULT 'in_use' NOT NULL,
  "category" text DEFAULT '数码硬件' NOT NULL,
  "brand" text,
  "purchase_price_cents" integer NOT NULL,
  "resale_price_cents" integer,
  "purchase_date" date NOT NULL,
  "retired_date" date,
  "warranty_until" date,
  "note" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "assets_status_kind_idx" ON "assets" USING btree ("status", "kind");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "assets_purchase_date_idx" ON "assets" USING btree ("purchase_date");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "body_metrics" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "recorded_on" date NOT NULL,
  "weight_kg" numeric(5, 2),
  "body_fat_pct" numeric(4, 1),
  "sleep_hours" numeric(4, 1),
  "resting_hr" integer,
  "steps" integer,
  "water_ml" integer,
  "note" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "body_metrics_date_idx" ON "body_metrics" USING btree ("recorded_on");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "exercise_library" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "name" text NOT NULL,
  "category" text DEFAULT '力量' NOT NULL,
  "muscle_group" text,
  "default_unit" text DEFAULT '次' NOT NULL,
  "note" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "exercise_library_name_idx" ON "exercise_library" USING btree ("name");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "workout_logs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "workout_date" date NOT NULL,
  "title" text NOT NULL,
  "duration_min" integer DEFAULT 30 NOT NULL,
  "calories" integer,
  "exercises" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "note" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "workout_logs_date_idx" ON "workout_logs" USING btree ("workout_date");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "focus_sessions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "title" text DEFAULT '专注番茄' NOT NULL,
  "task_id" uuid REFERENCES "public"."tasks"("id") ON DELETE SET NULL,
  "project_id" uuid REFERENCES "public"."projects"("id") ON DELETE SET NULL,
  "planned_min" integer DEFAULT 25 NOT NULL,
  "duration_min" integer NOT NULL,
  "status" "focus_session_status" DEFAULT 'completed' NOT NULL,
  "coins_earned" integer DEFAULT 0 NOT NULL,
  "started_at" timestamp with time zone NOT NULL,
  "ended_at" timestamp with time zone NOT NULL,
  "note" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "focus_sessions_started_idx" ON "focus_sessions" USING btree ("started_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "shop_rewards" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "title" text NOT NULL,
  "description" text,
  "cost_coins" integer NOT NULL,
  "stock" integer,
  "redeemed_count" integer DEFAULT 0 NOT NULL,
  "archived" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "shop_rewards_archived_idx" ON "shop_rewards" USING btree ("archived");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "coin_ledger" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "delta" integer NOT NULL,
  "reason" text NOT NULL,
  "source_type" text DEFAULT 'manual' NOT NULL,
  "source_id" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "coin_ledger_created_idx" ON "coin_ledger" USING btree ("created_at");
