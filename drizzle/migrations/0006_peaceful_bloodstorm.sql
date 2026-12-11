CREATE TYPE "public"."document_processing_page_status" AS ENUM('digital_text', 'ocr_text', 'no_text', 'failed');--> statement-breakpoint
CREATE TYPE "public"."document_processing_stage" AS ENUM('queued', 'validating', 'extracting_text', 'detecting_scanned_pages', 'performing_ocr', 'normalizing', 'extracting_profile', 'validating_evidence', 'completed');--> statement-breakpoint
CREATE TYPE "public"."document_processing_status" AS ENUM('queued', 'processing', 'partially_completed', 'completed', 'retryable_failure', 'failed', 'cancelled');--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'application.document_processing_requested';--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'application.document_processing_started';--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'application.document_processing_completed';--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'application.document_processing_partial';--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'application.document_processing_failed';--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'application.document_processing_retried';--> statement-breakpoint
CREATE TABLE "document_processing_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"application_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"requested_by_user_id" uuid,
	"idempotency_key" varchar(200) NOT NULL,
	"pipeline_version" varchar(64) NOT NULL,
	"status" "document_processing_status" DEFAULT 'queued' NOT NULL,
	"stage" "document_processing_stage" DEFAULT 'queued' NOT NULL,
	"attempt_count" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 3 NOT NULL,
	"available_at" timestamp with time zone DEFAULT now() NOT NULL,
	"lease_owner" uuid,
	"lease_expires_at" timestamp with time zone,
	"last_error_code" varchar(64),
	"last_error_message" varchar(500),
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_processing_jobs_org_id_uq" UNIQUE("organization_id","id"),
	CONSTRAINT "document_processing_jobs_idempotency_uq" UNIQUE("organization_id","idempotency_key"),
	CONSTRAINT "document_processing_jobs_org_app_id_uq" UNIQUE("organization_id","application_id","id"),
	CONSTRAINT "document_processing_jobs_attempts_ck" CHECK ("document_processing_jobs"."attempt_count" >= 0 and "document_processing_jobs"."max_attempts" between 1 and 10),
	CONSTRAINT "document_processing_jobs_lease_ck" CHECK (("document_processing_jobs"."lease_owner" is null) = ("document_processing_jobs"."lease_expires_at" is null))
);
--> statement-breakpoint
CREATE TABLE "document_processing_pages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"application_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"processing_job_id" uuid NOT NULL,
	"attempt_number" integer NOT NULL,
	"page_number" integer NOT NULL,
	"status" "document_processing_page_status" NOT NULL,
	"extraction_method" varchar(16),
	"original_text" text DEFAULT '' NOT NULL,
	"normalized_text" text DEFAULT '' NOT NULL,
	"confidence" integer,
	"error_code" varchar(64),
	"error_message" varchar(500),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_processing_pages_id_uq" UNIQUE("organization_id","id"),
	CONSTRAINT "document_processing_pages_attempt_page_uq" UNIQUE("organization_id","processing_job_id","attempt_number","page_number"),
	CONSTRAINT "document_processing_pages_numbers_ck" CHECK ("document_processing_pages"."attempt_number" > 0 and "document_processing_pages"."page_number" > 0),
	CONSTRAINT "document_processing_pages_method_ck" CHECK (("document_processing_pages"."status" = 'digital_text' and "document_processing_pages"."extraction_method" = 'pdf_text') or ("document_processing_pages"."status" = 'ocr_text' and "document_processing_pages"."extraction_method" = 'ocr') or ("document_processing_pages"."status" in ('no_text', 'failed') and ("document_processing_pages"."extraction_method" is null or "document_processing_pages"."extraction_method" in ('pdf_text', 'ocr')))),
	CONSTRAINT "document_processing_pages_confidence_ck" CHECK ("document_processing_pages"."confidence" is null or "document_processing_pages"."confidence" between 0 and 100)
);
--> statement-breakpoint
ALTER TABLE "application_profile_snapshots" ADD COLUMN "processing_job_id" uuid;--> statement-breakpoint
ALTER TABLE "application_profile_snapshots" ADD COLUMN "pipeline_version" varchar(64);--> statement-breakpoint
ALTER TABLE "application_profile_snapshots" ADD COLUMN "model_id" varchar(200);--> statement-breakpoint
ALTER TABLE "application_profile_snapshots" ADD COLUMN "prompt_version" varchar(64);--> statement-breakpoint
ALTER TABLE "document_processing_jobs" ADD CONSTRAINT "document_processing_jobs_application_fk" FOREIGN KEY ("organization_id","project_id","application_id") REFERENCES "public"."applications"("organization_id","project_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "document_processing_jobs" ADD CONSTRAINT "document_processing_jobs_document_fk" FOREIGN KEY ("organization_id","application_id","document_id") REFERENCES "public"."application_documents"("organization_id","application_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "document_processing_jobs" ADD CONSTRAINT "document_processing_jobs_requester_fk" FOREIGN KEY ("organization_id","requested_by_user_id") REFERENCES "public"."organization_memberships"("organization_id","user_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "document_processing_pages" ADD CONSTRAINT "document_processing_pages_job_fk" FOREIGN KEY ("organization_id","application_id","processing_job_id") REFERENCES "public"."document_processing_jobs"("organization_id","application_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "document_processing_pages" ADD CONSTRAINT "document_processing_pages_application_fk" FOREIGN KEY ("organization_id","project_id","application_id") REFERENCES "public"."applications"("organization_id","project_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "document_processing_pages" ADD CONSTRAINT "document_processing_pages_document_fk" FOREIGN KEY ("organization_id","application_id","document_id") REFERENCES "public"."application_documents"("organization_id","application_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "document_processing_jobs_queue_idx" ON "document_processing_jobs" USING btree ("status","available_at","created_at");--> statement-breakpoint
CREATE INDEX "document_processing_jobs_app_idx" ON "document_processing_jobs" USING btree ("organization_id","application_id","created_at");--> statement-breakpoint
CREATE INDEX "document_processing_jobs_doc_idx" ON "document_processing_jobs" USING btree ("organization_id","application_id","document_id","created_at");--> statement-breakpoint
CREATE INDEX "document_processing_pages_job_idx" ON "document_processing_pages" USING btree ("organization_id","processing_job_id","attempt_number","page_number");--> statement-breakpoint
ALTER TABLE "application_profile_snapshots" ADD CONSTRAINT "application_profile_snapshots_processing_job_fk" FOREIGN KEY ("organization_id","application_id","processing_job_id") REFERENCES "public"."document_processing_jobs"("organization_id","application_id","id") ON DELETE restrict ON UPDATE restrict;
--> statement-breakpoint
CREATE TRIGGER "document_processing_pages_immutable_trg" BEFORE UPDATE OR DELETE ON "document_processing_pages" FOR EACH ROW EXECUTE FUNCTION "reject_historical_record_update"();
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
    IF NEW.organization_id IS NULL OR NOT ((NEW.resource_type = 'application' AND EXISTS (SELECT 1 FROM "applications" a WHERE a.id = NEW.resource_id AND a.organization_id = NEW.organization_id)) OR (NEW.resource_type = 'application_document' AND EXISTS (SELECT 1 FROM "application_documents" d WHERE d.id = NEW.resource_id AND d.organization_id = NEW.organization_id)) OR (NEW.resource_type = 'document_processing_job' AND EXISTS (SELECT 1 FROM "document_processing_jobs" j WHERE j.id = NEW.resource_id AND j.organization_id = NEW.organization_id))) THEN RAISE EXCEPTION 'audit resource is missing or belongs to another organization' USING ERRCODE = '23503'; END IF;
  ELSIF NEW.event_type::text LIKE 'candidate.duplicate_%' THEN
    IF NEW.organization_id IS NULL OR NEW.resource_type <> 'candidate_duplicate_suggestion' OR NOT EXISTS (SELECT 1 FROM "candidate_duplicate_suggestions" d WHERE d.id = NEW.resource_id AND d.organization_id = NEW.organization_id) THEN RAISE EXCEPTION 'audit resource is missing or belongs to another organization' USING ERRCODE = '23503'; END IF;
  END IF;
  RETURN NEW;
END;
$$;
