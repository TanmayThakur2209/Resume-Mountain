CREATE TYPE "public"."duplicate_signal" AS ENUM('email', 'phone');--> statement-breakpoint
CREATE TYPE "public"."duplicate_suggestion_status" AS ENUM('suggested', 'confirmed', 'dismissed');--> statement-breakpoint
CREATE TYPE "public"."import_record_status" AS ENUM('uploaded', 'imported', 'discarded');--> statement-breakpoint
CREATE TYPE "public"."import_session_status" AS ENUM('open', 'cancelling', 'confirmed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."status_history_actor_type" AS ENUM('user', 'system');--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'project.created';--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'project.updated';--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'project.archived';--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'project.restored';--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'project.published';--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'project.closed';--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'project.membership_changed';--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'project.configuration_updated';--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'application.submitted';--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'application.imported';--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'application.status_changed';--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'application.note_created';--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'application.note_updated';--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'candidate.duplicate_suggested';--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'candidate.duplicate_confirmed';--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'candidate.duplicate_dismissed';--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'application.document_uploaded';--> statement-breakpoint
CREATE TABLE "project_configuration_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"configuration" jsonb NOT NULL,
	"questions" jsonb NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_config_versions_org_project_version_uq" UNIQUE("organization_id","project_id","version"),
	CONSTRAINT "project_config_versions_org_project_id_uq" UNIQUE("organization_id","project_id","id"),
	CONSTRAINT "project_config_versions_version_ck" CHECK ("project_configuration_versions"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE "application_import_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"import_session_id" uuid NOT NULL,
	"upload_key" varchar(128) NOT NULL,
	"original_filename" varchar(255) NOT NULL,
	"storage_key" varchar(36) NOT NULL,
	"file_size_bytes" integer NOT NULL,
	"sha256_checksum" varchar(64) NOT NULL,
	"candidate_name" varchar(200),
	"candidate_email" varchar(320),
	"normalized_email" varchar(320),
	"candidate_phone" varchar(40),
	"normalized_phone" varchar(40),
	"source_information" varchar(300),
	"manager_notes" text,
	"existing_candidate_id" uuid,
	"application_id" uuid,
	"status" "import_record_status" DEFAULT 'uploaded' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "application_import_records_upload_key_uq" UNIQUE("organization_id","import_session_id","upload_key"),
	CONSTRAINT "application_import_records_org_id_uq" UNIQUE("organization_id","id"),
	CONSTRAINT "application_import_records_session_id_uq" UNIQUE("organization_id","import_session_id","id"),
	CONSTRAINT "application_import_records_sha256_ck" CHECK ("application_import_records"."sha256_checksum" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "application_import_records_size_ck" CHECK ("application_import_records"."file_size_bytes" > 0)
);
--> statement-breakpoint
CREATE TABLE "application_import_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"status" "import_session_status" DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "application_import_sessions_org_id_uq" UNIQUE("organization_id","id"),
	CONSTRAINT "application_import_sessions_org_project_id_uq" UNIQUE("organization_id","project_id","id")
);
--> statement-breakpoint
CREATE TABLE "application_note_revisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"application_id" uuid NOT NULL,
	"note_id" uuid NOT NULL,
	"previous_body" text NOT NULL,
	"edited_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "application_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"application_id" uuid NOT NULL,
	"author_user_id" uuid NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "application_notes_org_id_uq" UNIQUE("organization_id","id"),
	CONSTRAINT "application_notes_org_project_application_id_uq" UNIQUE("organization_id","project_id","application_id","id"),
	CONSTRAINT "application_notes_body_nonempty_ck" CHECK (length(trim("application_notes"."body")) > 0)
);
--> statement-breakpoint
CREATE TABLE "application_status_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"application_id" uuid NOT NULL,
	"from_status" "application_status",
	"to_status" "application_status" NOT NULL,
	"actor_type" "status_history_actor_type" NOT NULL,
	"actor_user_id" uuid,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "application_status_history_org_id_uq" UNIQUE("organization_id","id"),
	CONSTRAINT "application_status_history_actor_ck" CHECK (("application_status_history"."actor_type" = 'system' and "application_status_history"."actor_user_id" is null) or ("application_status_history"."actor_type" = 'user' and "application_status_history"."actor_user_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "candidate_duplicate_suggestions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"application_id" uuid NOT NULL,
	"candidate_id" uuid NOT NULL,
	"possible_candidate_id" uuid NOT NULL,
	"signal" "duplicate_signal" NOT NULL,
	"status" "duplicate_suggestion_status" DEFAULT 'suggested' NOT NULL,
	"reviewed_by_user_id" uuid,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "candidate_duplicates_pair_signal_uq" UNIQUE("organization_id","application_id","candidate_id","possible_candidate_id","signal"),
	CONSTRAINT "candidate_duplicates_org_id_uq" UNIQUE("organization_id","id"),
	CONSTRAINT "candidate_duplicates_distinct_ck" CHECK ("candidate_duplicate_suggestions"."candidate_id" <> "candidate_duplicate_suggestions"."possible_candidate_id"),
	CONSTRAINT "candidate_duplicates_review_ck" CHECK (("candidate_duplicate_suggestions"."status" = 'suggested' and "candidate_duplicate_suggestions"."reviewed_by_user_id" is null and "candidate_duplicate_suggestions"."reviewed_at" is null) or ("candidate_duplicate_suggestions"."status" <> 'suggested' and "candidate_duplicate_suggestions"."reviewed_by_user_id" is not null and "candidate_duplicate_suggestions"."reviewed_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "project_memberships" DROP CONSTRAINT "project_memberships_no_self_assign_ck";--> statement-breakpoint
ALTER TABLE "recruitment_projects" ADD COLUMN "status_before_archive" "recruitment_project_status";--> statement-breakpoint
ALTER TABLE "recruitment_projects" ADD COLUMN "public_id" uuid;--> statement-breakpoint
ALTER TABLE "recruitment_projects" ADD COLUMN "configuration" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "recruitment_projects" ADD COLUMN "published_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "candidates" ADD COLUMN "full_name" varchar(200);--> statement-breakpoint
ALTER TABLE "candidates" ADD COLUMN "email" varchar(320);--> statement-breakpoint
ALTER TABLE "candidates" ADD COLUMN "normalized_email" varchar(320);--> statement-breakpoint
ALTER TABLE "candidates" ADD COLUMN "phone" varchar(40);--> statement-breakpoint
ALTER TABLE "candidates" ADD COLUMN "normalized_phone" varchar(40);--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "public_reference" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "configuration_version" integer;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "idempotency_key" varchar(128);--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "request_checksum" varchar(64);--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "source_information" varchar(300);--> statement-breakpoint
ALTER TABLE "application_questions" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "project_configuration_versions" ADD CONSTRAINT "project_config_versions_project_fk" FOREIGN KEY ("organization_id","project_id") REFERENCES "public"."recruitment_projects"("organization_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "project_configuration_versions" ADD CONSTRAINT "project_config_versions_creator_fk" FOREIGN KEY ("organization_id","created_by_user_id") REFERENCES "public"."organization_memberships"("organization_id","user_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "project_configuration_versions" ADD CONSTRAINT "project_config_versions_org_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "application_import_records" ADD CONSTRAINT "application_import_records_session_fk" FOREIGN KEY ("organization_id","project_id","import_session_id") REFERENCES "public"."application_import_sessions"("organization_id","project_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "application_import_records" ADD CONSTRAINT "application_import_records_candidate_fk" FOREIGN KEY ("organization_id","existing_candidate_id") REFERENCES "public"."candidates"("organization_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "application_import_records" ADD CONSTRAINT "application_import_records_application_fk" FOREIGN KEY ("organization_id","project_id","application_id") REFERENCES "public"."applications"("organization_id","project_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "application_import_sessions" ADD CONSTRAINT "application_import_sessions_project_fk" FOREIGN KEY ("organization_id","project_id") REFERENCES "public"."recruitment_projects"("organization_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "application_import_sessions" ADD CONSTRAINT "application_import_sessions_creator_fk" FOREIGN KEY ("organization_id","created_by_user_id") REFERENCES "public"."organization_memberships"("organization_id","user_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "application_note_revisions" ADD CONSTRAINT "application_note_revisions_note_fk" FOREIGN KEY ("organization_id","project_id","application_id","note_id") REFERENCES "public"."application_notes"("organization_id","project_id","application_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "application_note_revisions" ADD CONSTRAINT "application_note_revisions_editor_fk" FOREIGN KEY ("organization_id","edited_by_user_id") REFERENCES "public"."organization_memberships"("organization_id","user_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "application_notes" ADD CONSTRAINT "application_notes_application_fk" FOREIGN KEY ("organization_id","project_id","application_id") REFERENCES "public"."applications"("organization_id","project_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "application_notes" ADD CONSTRAINT "application_notes_author_fk" FOREIGN KEY ("organization_id","author_user_id") REFERENCES "public"."organization_memberships"("organization_id","user_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "application_status_history" ADD CONSTRAINT "application_status_history_application_fk" FOREIGN KEY ("organization_id","project_id","application_id") REFERENCES "public"."applications"("organization_id","project_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "application_status_history" ADD CONSTRAINT "application_status_history_actor_fk" FOREIGN KEY ("organization_id","actor_user_id") REFERENCES "public"."organization_memberships"("organization_id","user_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "candidate_duplicate_suggestions" ADD CONSTRAINT "candidate_duplicates_application_fk" FOREIGN KEY ("organization_id","project_id","application_id") REFERENCES "public"."applications"("organization_id","project_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "candidate_duplicate_suggestions" ADD CONSTRAINT "candidate_duplicates_candidate_fk" FOREIGN KEY ("organization_id","candidate_id") REFERENCES "public"."candidates"("organization_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "candidate_duplicate_suggestions" ADD CONSTRAINT "candidate_duplicates_possible_candidate_fk" FOREIGN KEY ("organization_id","possible_candidate_id") REFERENCES "public"."candidates"("organization_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "candidate_duplicate_suggestions" ADD CONSTRAINT "candidate_duplicates_reviewer_fk" FOREIGN KEY ("organization_id","reviewed_by_user_id") REFERENCES "public"."organization_memberships"("organization_id","user_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "project_config_versions_project_idx" ON "project_configuration_versions" USING btree ("organization_id","project_id","version");--> statement-breakpoint
CREATE INDEX "application_import_records_session_idx" ON "application_import_records" USING btree ("organization_id","import_session_id","status");--> statement-breakpoint
CREATE INDEX "application_import_sessions_project_idx" ON "application_import_sessions" USING btree ("organization_id","project_id","created_at");--> statement-breakpoint
CREATE INDEX "application_note_revisions_note_idx" ON "application_note_revisions" USING btree ("organization_id","note_id","created_at");--> statement-breakpoint
CREATE INDEX "application_notes_application_idx" ON "application_notes" USING btree ("organization_id","application_id","created_at");--> statement-breakpoint
CREATE INDEX "application_status_history_application_idx" ON "application_status_history" USING btree ("organization_id","application_id","occurred_at");--> statement-breakpoint
CREATE INDEX "candidate_duplicates_project_status_idx" ON "candidate_duplicate_suggestions" USING btree ("organization_id","project_id","status","created_at");--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_configuration_version_fk" FOREIGN KEY ("organization_id","project_id","configuration_version") REFERENCES "public"."project_configuration_versions"("organization_id","project_id","version") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "recruitment_projects_public_id_uq" ON "recruitment_projects" USING btree ("public_id");--> statement-breakpoint
CREATE INDEX "candidates_org_email_idx" ON "candidates" USING btree ("organization_id","normalized_email");--> statement-breakpoint
CREATE INDEX "candidates_org_phone_idx" ON "candidates" USING btree ("organization_id","normalized_phone");--> statement-breakpoint
CREATE UNIQUE INDEX "applications_idempotency_uq" ON "applications" USING btree ("organization_id","project_id","idempotency_key");--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_public_reference_uq" UNIQUE("public_reference");--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_idempotency_pair_ck" CHECK (("applications"."idempotency_key" is null and "applications"."request_checksum" is null) or ("applications"."idempotency_key" is not null and "applications"."request_checksum" ~ '^[a-f0-9]{64}$'));
--> statement-breakpoint
CREATE FUNCTION "guard_project_membership_self_assignment"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.assigned_by_user_id = NEW.user_id AND NOT (
    TG_OP = 'INSERT' AND NEW.role = 'project_manager' AND NEW.status = 'active' AND EXISTS (
      SELECT 1 FROM "recruitment_projects" p
      WHERE p.id = NEW.project_id AND p.organization_id = NEW.organization_id AND p.created_by_user_id = NEW.user_id
    )
  ) THEN
    RAISE EXCEPTION 'project members cannot assign themselves' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "project_memberships_self_assignment_trg" BEFORE INSERT OR UPDATE ON "project_memberships" FOR EACH ROW EXECUTE FUNCTION "guard_project_membership_self_assignment"();
--> statement-breakpoint
CREATE TRIGGER "project_configuration_versions_immutable_trg" BEFORE UPDATE OR DELETE ON "project_configuration_versions" FOR EACH ROW EXECUTE FUNCTION "reject_historical_record_update"();
--> statement-breakpoint
CREATE TRIGGER "application_status_history_immutable_trg" BEFORE UPDATE OR DELETE ON "application_status_history" FOR EACH ROW EXECUTE FUNCTION "reject_historical_record_update"();
--> statement-breakpoint
CREATE TRIGGER "application_note_revisions_immutable_trg" BEFORE UPDATE OR DELETE ON "application_note_revisions" FOR EACH ROW EXECUTE FUNCTION "reject_historical_record_update"();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "validate_audit_resource_scope"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.event_type IN ('auth.login_succeeded', 'auth.logout', 'auth.session_revoked') THEN
    IF NEW.resource_type <> 'auth_session' OR NOT EXISTS (
      SELECT 1 FROM "auth_sessions" s WHERE s.id = NEW.resource_id AND s.organization_id = NEW.organization_id
    ) THEN RAISE EXCEPTION 'audit resource is missing or belongs to another organization' USING ERRCODE = '23503'; END IF;
  ELSIF NEW.event_type = 'organization.membership_created' THEN
    IF NEW.resource_type <> 'organization_membership' OR NOT EXISTS (
      SELECT 1 FROM "organization_memberships" m WHERE m.id = NEW.resource_id AND m.organization_id = NEW.organization_id
    ) THEN RAISE EXCEPTION 'audit resource is missing or belongs to another organization' USING ERRCODE = '23503'; END IF;
  ELSIF NEW.event_type = 'auth.login_failed' THEN
    IF NEW.resource_type <> 'login_attempt' OR NEW.organization_id IS NOT NULL OR NEW.resource_id IS NOT NULL THEN RAISE EXCEPTION 'unauthenticated login events cannot reference tenant resources' USING ERRCODE = '23514'; END IF;
  ELSIF NEW.event_type::text LIKE 'project.%' THEN
    IF NEW.organization_id IS NULL OR NOT (
      (NEW.resource_type = 'recruitment_project' AND EXISTS (SELECT 1 FROM "recruitment_projects" p WHERE p.id = NEW.resource_id AND p.organization_id = NEW.organization_id)) OR
      (NEW.resource_type = 'project_membership' AND EXISTS (SELECT 1 FROM "project_memberships" m WHERE m.id = NEW.resource_id AND m.organization_id = NEW.organization_id)) OR
      (NEW.resource_type = 'project_configuration_version' AND EXISTS (SELECT 1 FROM "project_configuration_versions" v WHERE v.id = NEW.resource_id AND v.organization_id = NEW.organization_id))
    ) THEN RAISE EXCEPTION 'audit resource is missing or belongs to another organization' USING ERRCODE = '23503'; END IF;
  ELSIF NEW.event_type::text LIKE 'application.%' THEN
    IF NEW.organization_id IS NULL OR NOT (
      (NEW.resource_type = 'application' AND EXISTS (SELECT 1 FROM "applications" a WHERE a.id = NEW.resource_id AND a.organization_id = NEW.organization_id)) OR
      (NEW.resource_type = 'application_document' AND EXISTS (SELECT 1 FROM "application_documents" d WHERE d.id = NEW.resource_id AND d.organization_id = NEW.organization_id))
    ) THEN RAISE EXCEPTION 'audit resource is missing or belongs to another organization' USING ERRCODE = '23503'; END IF;
  ELSIF NEW.event_type::text LIKE 'candidate.duplicate_%' THEN
    IF NEW.organization_id IS NULL OR NEW.resource_type <> 'candidate_duplicate_suggestion' OR NOT EXISTS (
      SELECT 1 FROM "candidate_duplicate_suggestions" d WHERE d.id = NEW.resource_id AND d.organization_id = NEW.organization_id
    ) THEN RAISE EXCEPTION 'audit resource is missing or belongs to another organization' USING ERRCODE = '23503'; END IF;
  END IF;
  RETURN NEW;
END;
$$;
