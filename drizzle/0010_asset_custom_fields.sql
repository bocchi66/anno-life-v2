ALTER TABLE "assets" ALTER COLUMN "kind" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "assets" ALTER COLUMN "kind" TYPE text USING "kind"::text;--> statement-breakpoint
ALTER TABLE "assets" ALTER COLUMN "kind" SET DEFAULT 'long_term';--> statement-breakpoint
ALTER TABLE "assets" ALTER COLUMN "status" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "assets" ALTER COLUMN "status" TYPE text USING "status"::text;--> statement-breakpoint
ALTER TABLE "assets" ALTER COLUMN "status" SET DEFAULT 'in_use';
