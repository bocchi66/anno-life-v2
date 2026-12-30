CREATE TABLE IF NOT EXISTS "document_folders" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "name" text NOT NULL,
  "parent_id" uuid REFERENCES "document_folders"("id") ON DELETE SET NULL,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "document_folders_parent_order_idx" ON "document_folders" USING btree ("parent_id","sort_order","name");--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "folder_id" uuid REFERENCES "document_folders"("id") ON DELETE SET NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "documents_folder_updated_idx" ON "documents" USING btree ("archived","folder_id","updated_at");
