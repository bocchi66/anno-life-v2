DO $$ BEGIN
  CREATE TYPE "public"."task_status" AS ENUM('todo', 'in_progress', 'done', 'cancelled');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."task_priority" AS ENUM('p1', 'p2', 'p3', 'p4');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "tasks" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "title" text NOT NULL,
  "description" text,
  "status" "task_status" DEFAULT 'todo' NOT NULL,
  "priority" "task_priority" DEFAULT 'p2' NOT NULL,
  "tags" text[] DEFAULT '{}'::text[] NOT NULL,
  "is_all_day" boolean DEFAULT true NOT NULL,
  "due_date" date,
  "start_at" timestamp with time zone,
  "end_at" timestamp with time zone,
  "completed_at" timestamp with time zone,
  "recurrence_rule" jsonb,
  "recurrence_parent_id" uuid,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "project_id" uuid,
  "goal_id" uuid,
  "linked_item_id" uuid REFERENCES "public"."items"("id") ON DELETE SET NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tasks_due_status_idx" ON "tasks" USING btree ("due_date", "status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tasks_status_order_idx" ON "tasks" USING btree ("status", "sort_order");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tasks_completed_idx" ON "tasks" USING btree ("completed_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tasks_project_idx" ON "tasks" USING btree ("project_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "task_subtasks" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "task_id" uuid NOT NULL REFERENCES "public"."tasks"("id") ON DELETE CASCADE,
  "title" text NOT NULL,
  "completed" boolean DEFAULT false NOT NULL,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "task_subtasks_task_idx" ON "task_subtasks" USING btree ("task_id", "sort_order");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "memos" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "content" text NOT NULL,
  "tags" text[] DEFAULT '{}'::text[] NOT NULL,
  "pinned" boolean DEFAULT false NOT NULL,
  "archived" boolean DEFAULT false NOT NULL,
  "attachment_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
  "linked_item_id" uuid REFERENCES "public"."items"("id") ON DELETE SET NULL,
  "source" text DEFAULT 'web' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "memos_archived_pinned_created_idx" ON "memos" USING btree ("archived", "pinned", "created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "memos_created_idx" ON "memos" USING btree ("created_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "memo_relations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "memo_id" uuid NOT NULL REFERENCES "public"."memos"("id") ON DELETE CASCADE,
  "related_memo_id" uuid NOT NULL REFERENCES "public"."memos"("id") ON DELETE CASCADE,
  "relation_type" text DEFAULT 'reference' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "memo_relations_unique_idx" ON "memo_relations" USING btree ("memo_id", "related_memo_id", "relation_type");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "memo_relations_related_idx" ON "memo_relations" USING btree ("related_memo_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "documents" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "title" text NOT NULL,
  "category" text DEFAULT '知识笔记' NOT NULL,
  "content" text DEFAULT '' NOT NULL,
  "tags" text[] DEFAULT '{}'::text[] NOT NULL,
  "pinned" boolean DEFAULT false NOT NULL,
  "archived" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "documents_category_updated_idx" ON "documents" USING btree ("archived", "category", "updated_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "attachments" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "filename" text NOT NULL,
  "mime_type" text NOT NULL,
  "size_bytes" integer NOT NULL,
  "storage_path" text NOT NULL,
  "entity_type" text,
  "entity_id" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "attachments_storage_path_idx" ON "attachments" USING btree ("storage_path");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "attachments_entity_idx" ON "attachments" USING btree ("entity_type", "entity_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "api_tokens" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "name" text NOT NULL,
  "token_prefix" text NOT NULL,
  "token_hash" text NOT NULL,
  "scopes" text[] DEFAULT '{read,memos:write,tasks:write}'::text[] NOT NULL,
  "last_used_at" timestamp with time zone,
  "expires_at" timestamp with time zone,
  "revoked_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "api_tokens_hash_idx" ON "api_tokens" USING btree ("token_hash");
