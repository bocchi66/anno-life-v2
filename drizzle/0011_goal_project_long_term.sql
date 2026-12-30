ALTER TABLE "goals" ADD COLUMN IF NOT EXISTS "is_long_term" boolean NOT NULL DEFAULT false;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "is_long_term" boolean NOT NULL DEFAULT false;
