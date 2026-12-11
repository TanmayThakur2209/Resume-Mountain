CREATE TYPE "public"."interview_status" AS ENUM('scheduled', 'completed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."interview_type" AS ENUM('video', 'onsite', 'phone', 'other');--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'interview.scheduled';--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'interview.updated';--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'interview.completed';--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'interview.cancelled';--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'interview.feedback_recorded';--> statement-breakpoint
CREATE TABLE "interview_feedback_revisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"application_id" uuid NOT NULL,
	"interview_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"feedback" jsonb NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "interview_feedback_revisions_org_id_uq" UNIQUE("organization_id","id"),
	CONSTRAINT "interview_feedback_revisions_interview_version_uq" UNIQUE("organization_id","interview_id","version"),
	CONSTRAINT "interview_feedback_revisions_version_ck" CHECK ("interview_feedback_revisions"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE "interviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"application_id" uuid NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"interview_type" "interview_type" NOT NULL,
	"scheduled_at" timestamp with time zone NOT NULL,
	"location" text,
	"meeting_link" varchar(1000),
	"interviewer_name" varchar(160) NOT NULL,
	"interviewer_email" varchar(320),
	"instructions" text,
	"status" "interview_status" DEFAULT 'scheduled' NOT NULL,
	"completed_at" timestamp with time zone,
	"completed_by_user_id" uuid,
	"cancelled_at" timestamp with time zone,
	"cancelled_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "interviews_org_id_uq" UNIQUE("organization_id","id"),
	CONSTRAINT "interviews_org_project_application_id_uq" UNIQUE("organization_id","project_id","application_id","id"),
	CONSTRAINT "interviews_location_ck" CHECK ("interviews"."location" is not null or "interviews"."meeting_link" is not null),
	CONSTRAINT "interviews_state_ck" CHECK (("interviews"."status" = 'scheduled' and "interviews"."completed_at" is null and "interviews"."completed_by_user_id" is null and "interviews"."cancelled_at" is null and "interviews"."cancelled_by_user_id" is null) or ("interviews"."status" = 'completed' and "interviews"."completed_at" is not null and "interviews"."completed_by_user_id" is not null and "interviews"."cancelled_at" is null and "interviews"."cancelled_by_user_id" is null) or ("interviews"."status" = 'cancelled' and "interviews"."cancelled_at" is not null and "interviews"."cancelled_by_user_id" is not null and "interviews"."completed_at" is null and "interviews"."completed_by_user_id" is null)),
	CONSTRAINT "interviews_interviewer_name_ck" CHECK (length(trim("interviews"."interviewer_name")) > 0)
);
--> statement-breakpoint
ALTER TABLE "interview_feedback_revisions" ADD CONSTRAINT "interview_feedback_revisions_interview_fk" FOREIGN KEY ("organization_id","project_id","application_id","interview_id") REFERENCES "public"."interviews"("organization_id","project_id","application_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "interview_feedback_revisions" ADD CONSTRAINT "interview_feedback_revisions_author_fk" FOREIGN KEY ("organization_id","created_by_user_id") REFERENCES "public"."organization_memberships"("organization_id","user_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "interviews" ADD CONSTRAINT "interviews_application_fk" FOREIGN KEY ("organization_id","project_id","application_id") REFERENCES "public"."applications"("organization_id","project_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "interviews" ADD CONSTRAINT "interviews_creator_fk" FOREIGN KEY ("organization_id","created_by_user_id") REFERENCES "public"."organization_memberships"("organization_id","user_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "interviews" ADD CONSTRAINT "interviews_completer_fk" FOREIGN KEY ("organization_id","completed_by_user_id") REFERENCES "public"."organization_memberships"("organization_id","user_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "interviews" ADD CONSTRAINT "interviews_canceller_fk" FOREIGN KEY ("organization_id","cancelled_by_user_id") REFERENCES "public"."organization_memberships"("organization_id","user_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "interview_feedback_revisions_history_idx" ON "interview_feedback_revisions" USING btree ("organization_id","interview_id","version");--> statement-breakpoint
CREATE INDEX "interviews_project_schedule_idx" ON "interviews" USING btree ("organization_id","project_id","status","scheduled_at");--> statement-breakpoint
CREATE INDEX "interviews_application_schedule_idx" ON "interviews" USING btree ("organization_id","application_id","scheduled_at");
--> statement-breakpoint
CREATE TRIGGER "interview_feedback_revisions_immutable_trg" BEFORE UPDATE OR DELETE ON "interview_feedback_revisions" FOR EACH ROW EXECUTE FUNCTION "reject_historical_record_update"();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "validate_audit_resource_scope"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.event_type IN ('auth.login_succeeded', 'auth.logout', 'auth.session_revoked') THEN
    IF NEW.resource_type <> 'auth_session' OR NOT EXISTS (SELECT 1 FROM "auth_sessions" s WHERE s.id = NEW.resource_id AND s.organization_id = NEW.organization_id) THEN RAISE EXCEPTION 'audit resource is missing or belongs to another organization' USING ERRCODE = '23503'; END IF;
  ELSIF NEW.event_type = 'organization.membership_created' THEN
    IF NEW.resource_type <> 'organization_membership' OR NOT EXISTS (SELECT 1 FROM "organization_memberships" m WHERE m.id = NEW.resource_id AND m.organization_id = NEW.organization_id) THEN RAISE EXCEPTION 'audit resource is missing or belongs to another organization' USING ERRCODE = '23503'; END IF;
  ELSIF NEW.event_type = 'auth.login_failed' THEN
    IF NEW.resource_type <> 'login_attempt' OR NEW.organization_id IS NOT NULL OR NEW.resource_id IS NOT NULL THEN RAISE EXCEPTION 'unauthenticated login events cannot reference tenant resources' USING ERRCODE = '23514'; END IF;
  ELSIF NEW.event_type::text LIKE 'project.%' THEN
    IF NEW.organization_id IS NULL OR NOT ((NEW.resource_type = 'recruitment_project' AND EXISTS (SELECT 1 FROM "recruitment_projects" p WHERE p.id = NEW.resource_id AND p.organization_id = NEW.organization_id)) OR (NEW.resource_type = 'project_membership' AND EXISTS (SELECT 1 FROM "project_memberships" m WHERE m.id = NEW.resource_id AND m.organization_id = NEW.organization_id)) OR (NEW.resource_type = 'project_configuration_version' AND EXISTS (SELECT 1 FROM "project_configuration_versions" v WHERE v.id = NEW.resource_id AND v.organization_id = NEW.organization_id))) THEN RAISE EXCEPTION 'audit resource is missing or belongs to another organization' USING ERRCODE = '23503'; END IF;
  ELSIF NEW.event_type::text LIKE 'application.%' THEN
    IF NEW.organization_id IS NULL OR NOT ((NEW.resource_type = 'application' AND EXISTS (SELECT 1 FROM "applications" a WHERE a.id = NEW.resource_id AND a.organization_id = NEW.organization_id)) OR (NEW.resource_type = 'application_document' AND EXISTS (SELECT 1 FROM "application_documents" d WHERE d.id = NEW.resource_id AND d.organization_id = NEW.organization_id)) OR (NEW.resource_type = 'document_processing_job' AND EXISTS (SELECT 1 FROM "document_processing_jobs" j WHERE j.id = NEW.resource_id AND j.organization_id = NEW.organization_id)) OR (NEW.resource_type = 'application_shortlist' AND EXISTS (SELECT 1 FROM "application_shortlists" s WHERE s.id = NEW.resource_id AND s.organization_id = NEW.organization_id))) THEN RAISE EXCEPTION 'audit resource is missing or belongs to another organization' USING ERRCODE = '23503'; END IF;
  ELSIF NEW.event_type::text LIKE 'candidate.duplicate_%' THEN
    IF NEW.organization_id IS NULL OR NEW.resource_type <> 'candidate_duplicate_suggestion' OR NOT EXISTS (SELECT 1 FROM "candidate_duplicate_suggestions" d WHERE d.id = NEW.resource_id AND d.organization_id = NEW.organization_id) THEN RAISE EXCEPTION 'audit resource is missing or belongs to another organization' USING ERRCODE = '23503'; END IF;
  ELSIF NEW.event_type::text LIKE 'interview.%' THEN
    IF NEW.organization_id IS NULL OR NEW.resource_type <> 'interview' OR NOT EXISTS (SELECT 1 FROM "interviews" i WHERE i.id = NEW.resource_id AND i.organization_id = NEW.organization_id) THEN RAISE EXCEPTION 'audit resource is missing or belongs to another organization' USING ERRCODE = '23503'; END IF;
  END IF;
  RETURN NEW;
END;
$$;
