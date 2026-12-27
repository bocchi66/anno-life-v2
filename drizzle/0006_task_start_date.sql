ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "start_date" date;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tasks_start_due_idx" ON "tasks" USING btree ("start_date", "due_date");
