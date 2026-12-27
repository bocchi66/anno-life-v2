CREATE INDEX IF NOT EXISTS "entries_status_finished_idx" ON "entries" USING btree ("status","finished_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "entries_status_updated_idx" ON "entries" USING btree ("status","updated_at" DESC);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "entries_started_idx" ON "entries" USING btree ("started_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "entries_finished_idx" ON "entries" USING btree ("finished_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "entries_rating_idx" ON "entries" USING btree ("rating" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "entries_total_time_idx" ON "entries" USING btree ("total_time_min" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "items_updated_idx" ON "items" USING btree ("updated_at" DESC);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "items_release_date_idx" ON "items" USING btree ("release_date" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "memos_archived_created_idx" ON "memos" USING btree ("archived","created_at" DESC);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "documents_archived_updated_idx" ON "documents" USING btree ("archived","updated_at" DESC);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "reviews_created_idx" ON "reviews" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "periodic_reviews_updated_idx" ON "periodic_reviews" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "periodic_reviews_start_date_idx" ON "periodic_reviews" USING btree ("start_date" DESC);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tasks_updated_idx" ON "tasks" USING btree ("updated_at" DESC);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tasks_created_idx" ON "tasks" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "persons_name_idx" ON "persons" USING btree ("name");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "collection_entries_entry_idx" ON "collection_entries" USING btree ("entry_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "coin_ledger_source_created_idx" ON "coin_ledger" USING btree ("source_type","created_at");--> statement-breakpoint
DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS "pg_trgm";
  CREATE INDEX IF NOT EXISTS "memos_content_trgm_idx" ON "memos" USING gin ("content" gin_trgm_ops);
  CREATE INDEX IF NOT EXISTS "items_title_trgm_idx" ON "items" USING gin ("title" gin_trgm_ops);
  CREATE INDEX IF NOT EXISTS "tasks_title_trgm_idx" ON "tasks" USING gin ("title" gin_trgm_ops);
  CREATE INDEX IF NOT EXISTS "documents_title_trgm_idx" ON "documents" USING gin ("title" gin_trgm_ops);
EXCEPTION
  WHEN OTHERS THEN NULL;
END $$;
