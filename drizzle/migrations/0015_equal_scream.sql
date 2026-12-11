CREATE TYPE "public"."communication_status" AS ENUM('draft', 'sending', 'sent', 'simulated', 'failed');--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'communication.draft_created';--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'communication.draft_updated';--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'communication.approved';--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'communication.sent';--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'communication.simulated';--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'communication.delivery_failed';--> statement-breakpoint
CREATE TABLE "communications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"application_id" uuid NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"updated_by_user_id" uuid NOT NULL,
	"recipient_email" varchar(320) NOT NULL,
	"subject" varchar(300) NOT NULL,
	"body" text NOT NULL,
	"status" "communication_status" DEFAULT 'draft' NOT NULL,
	"approved_by_user_id" uuid,
	"approved_at" timestamp with time zone,
	"approved_content_hash" varchar(64),
	"idempotency_key" uuid,
	"delivery_provider" varchar(32),
	"sent_by_user_id" uuid,
	"sender_email" varchar(320),
	"provider_message_id" varchar(512),
	"sent_at" timestamp with time zone,
	"delivery_error_code" varchar(80),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "communications_org_id_uq" UNIQUE("organization_id","id"),
	CONSTRAINT "communications_idempotency_uq" UNIQUE("organization_id","idempotency_key"),
	CONSTRAINT "communications_recipient_ck" CHECK ("communications"."recipient_email" = lower(trim("communications"."recipient_email")) AND "communications"."recipient_email" ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
	CONSTRAINT "communications_subject_ck" CHECK (length(trim("communications"."subject")) > 0),
	CONSTRAINT "communications_body_ck" CHECK (length(trim("communications"."body")) > 0),
	CONSTRAINT "communications_approval_ck" CHECK (("communications"."status" = 'draft' and "communications"."approved_by_user_id" is null and "communications"."approved_at" is null and "communications"."approved_content_hash" is null and "communications"."idempotency_key" is null) or ("communications"."status" <> 'draft' and "communications"."approved_by_user_id" is not null and "communications"."approved_at" is not null and "communications"."approved_content_hash" ~ '^[a-f0-9]{64}$' and "communications"."idempotency_key" is not null)),
	CONSTRAINT "communications_delivery_ck" CHECK (("communications"."status" = 'draft' and "communications"."sent_at" is null and "communications"."delivery_error_code" is null and "communications"."sent_by_user_id" is null) or ("communications"."status" = 'sending' and "communications"."sent_at" is null and "communications"."delivery_error_code" is null and "communications"."sent_by_user_id" is null and "communications"."delivery_provider" is not null) or ("communications"."status" = 'sent' and "communications"."sent_at" is not null and "communications"."sender_email" is not null and "communications"."sent_by_user_id" is not null and "communications"."delivery_error_code" is null) or ("communications"."status" = 'simulated' and "communications"."sent_at" is null and "communications"."sender_email" is null and "communications"."sent_by_user_id" is null and "communications"."delivery_provider" = 'local_test' and "communications"."delivery_error_code" is null) or ("communications"."status" = 'failed' and "communications"."sent_at" is null and "communications"."delivery_error_code" is not null and "communications"."sent_by_user_id" is null and "communications"."delivery_provider" is not null))
);
--> statement-breakpoint
ALTER TABLE "communications" ADD CONSTRAINT "communications_application_fk" FOREIGN KEY ("organization_id","project_id","application_id") REFERENCES "public"."applications"("organization_id","project_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "communications" ADD CONSTRAINT "communications_creator_fk" FOREIGN KEY ("organization_id","created_by_user_id") REFERENCES "public"."organization_memberships"("organization_id","user_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "communications" ADD CONSTRAINT "communications_updater_fk" FOREIGN KEY ("organization_id","updated_by_user_id") REFERENCES "public"."organization_memberships"("organization_id","user_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "communications" ADD CONSTRAINT "communications_approver_fk" FOREIGN KEY ("organization_id","approved_by_user_id") REFERENCES "public"."organization_memberships"("organization_id","user_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "communications" ADD CONSTRAINT "communications_sender_fk" FOREIGN KEY ("organization_id","sent_by_user_id") REFERENCES "public"."organization_memberships"("organization_id","user_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "communications_project_created_idx" ON "communications" USING btree ("organization_id","project_id","created_at");--> statement-breakpoint
CREATE INDEX "communications_application_created_idx" ON "communications" USING btree ("organization_id","application_id","created_at");--> statement-breakpoint
CREATE INDEX "communications_project_status_idx" ON "communications" USING btree ("organization_id","project_id","status","updated_at");--> statement-breakpoint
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
  ELSIF NEW.event_type::text LIKE 'communication.%' THEN
    IF NEW.organization_id IS NULL OR NEW.resource_type <> 'communication' OR NOT EXISTS (SELECT 1 FROM "communications" c WHERE c.id = NEW.resource_id AND c.organization_id = NEW.organization_id) THEN RAISE EXCEPTION 'audit resource is missing or belongs to another organization' USING ERRCODE = '23503'; END IF;
  END IF;
  RETURN NEW;
END;
$$;
