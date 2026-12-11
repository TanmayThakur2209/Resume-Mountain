ALTER TYPE "public"."audit_event_type" ADD VALUE 'application.shortlist_added' BEFORE 'candidate.duplicate_suggested';--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'application.shortlist_removed' BEFORE 'candidate.duplicate_suggested';--> statement-breakpoint
CREATE TABLE "application_shortlists" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"application_id" uuid NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"added_by_user_id" uuid NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_by_user_id" uuid,
	"removed_at" timestamp with time zone,
	CONSTRAINT "application_shortlists_org_id_uq" UNIQUE("organization_id","id"),
	CONSTRAINT "application_shortlists_application_uq" UNIQUE("organization_id","application_id"),
	CONSTRAINT "application_shortlists_active_state_ck" CHECK (("application_shortlists"."is_active" and "application_shortlists"."removed_by_user_id" is null and "application_shortlists"."removed_at" is null) or (not "application_shortlists"."is_active" and "application_shortlists"."removed_by_user_id" is not null and "application_shortlists"."removed_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "application_shortlists" ADD CONSTRAINT "application_shortlists_application_fk" FOREIGN KEY ("organization_id","project_id","application_id") REFERENCES "public"."applications"("organization_id","project_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "application_shortlists" ADD CONSTRAINT "application_shortlists_added_by_fk" FOREIGN KEY ("organization_id","added_by_user_id") REFERENCES "public"."organization_memberships"("organization_id","user_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "application_shortlists" ADD CONSTRAINT "application_shortlists_removed_by_fk" FOREIGN KEY ("organization_id","removed_by_user_id") REFERENCES "public"."organization_memberships"("organization_id","user_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "application_shortlists_project_active_idx" ON "application_shortlists" USING btree ("organization_id","project_id","added_at");