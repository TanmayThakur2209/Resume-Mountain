ALTER TYPE "public"."audit_event_type" ADD VALUE 'project.deleted' BEFORE 'project.membership_changed';--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'application.deleted' BEFORE 'application.imported';--> statement-breakpoint
ALTER TYPE "public"."evaluation_item_status" ADD VALUE 'cancelled';--> statement-breakpoint
ALTER TABLE "recruitment_projects" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
