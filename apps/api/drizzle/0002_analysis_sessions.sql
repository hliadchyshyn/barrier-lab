ALTER TABLE "profiles" ADD COLUMN "course_presets" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "kind" text DEFAULT 'hurdles' NOT NULL;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "course" jsonb;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "calibration" jsonb;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "metrics" jsonb;