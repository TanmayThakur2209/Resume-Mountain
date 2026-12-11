CREATE TYPE "public"."application_document_type" AS ENUM('resume', 'cover_letter', 'supporting_document');--> statement-breakpoint
CREATE TYPE "public"."application_question_type" AS ENUM('short_text', 'long_text', 'single_choice', 'multiple_choice', 'boolean');--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_org_id_uq" UNIQUE("organization_id","id");--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_org_project_id_uq" UNIQUE("organization_id","project_id","id");--> statement-breakpoint
CREATE TABLE "application_answers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"application_id" uuid NOT NULL,
	"question_id" uuid NOT NULL,
	"question_text_snapshot" text NOT NULL,
	"question_type_snapshot" "application_question_type" NOT NULL,
	"answer_value" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "application_answers_org_id_uq" UNIQUE("organization_id","id"),
	CONSTRAINT "application_answers_once_uq" UNIQUE("organization_id","application_id","question_id"),
	CONSTRAINT "application_answers_question_snapshot_nonempty_ck" CHECK (length(trim("application_answers"."question_text_snapshot")) > 0)
);
--> statement-breakpoint
CREATE TABLE "application_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"application_id" uuid NOT NULL,
	"document_type" "application_document_type" NOT NULL,
	"original_filename" varchar(255) NOT NULL,
	"storage_key" varchar(36) NOT NULL,
	"mime_type" varchar(127) NOT NULL,
	"file_size_bytes" integer NOT NULL,
	"sha256_checksum" varchar(64) NOT NULL,
	"uploaded_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "application_documents_org_id_uq" UNIQUE("organization_id","id"),
	CONSTRAINT "application_documents_storage_key_uq" UNIQUE("storage_key"),
	CONSTRAINT "application_documents_filename_nonempty_ck" CHECK (length(trim("application_documents"."original_filename")) > 0),
	CONSTRAINT "application_documents_pdf_only_ck" CHECK ("application_documents"."mime_type" = 'application/pdf'),
	CONSTRAINT "application_documents_size_positive_ck" CHECK ("application_documents"."file_size_bytes" > 0),
	CONSTRAINT "application_documents_sha256_ck" CHECK ("application_documents"."sha256_checksum" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
CREATE TABLE "application_profile_snapshot_documents" (
	"organization_id" uuid NOT NULL,
	"application_id" uuid NOT NULL,
	"snapshot_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "profile_snapshot_documents_pair_uq" UNIQUE("organization_id","snapshot_id","document_id")
);
--> statement-breakpoint
CREATE TABLE "application_profile_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"application_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"profile_data" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by_user_id" uuid,
	CONSTRAINT "application_profile_snapshots_org_app_id_uq" UNIQUE("organization_id","application_id","id"),
	CONSTRAINT "application_profile_snapshots_version_uq" UNIQUE("organization_id","application_id","version"),
	CONSTRAINT "application_profile_snapshots_version_positive_ck" CHECK ("application_profile_snapshots"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE "application_questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"question_text" text NOT NULL,
	"question_type" "application_question_type" NOT NULL,
	"required" boolean DEFAULT false NOT NULL,
	"display_order" integer NOT NULL,
	"options" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "application_questions_org_project_id_uq" UNIQUE("organization_id","project_id","id"),
	CONSTRAINT "application_questions_order_uq" UNIQUE("organization_id","project_id","display_order"),
	CONSTRAINT "application_questions_text_nonempty_ck" CHECK (length(trim("application_questions"."question_text")) > 0),
	CONSTRAINT "application_questions_order_nonnegative_ck" CHECK ("application_questions"."display_order" >= 0),
	CONSTRAINT "application_questions_options_ck" CHECK (("application_questions"."question_type" in ('single_choice', 'multiple_choice') and "application_questions"."options" is not null) or ("application_questions"."question_type" in ('short_text', 'long_text', 'boolean') and "application_questions"."options" is null))
);
--> statement-breakpoint
ALTER TABLE "application_answers" ADD CONSTRAINT "application_answers_application_fk" FOREIGN KEY ("organization_id","project_id","application_id") REFERENCES "public"."applications"("organization_id","project_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "application_answers" ADD CONSTRAINT "application_answers_question_fk" FOREIGN KEY ("organization_id","project_id","question_id") REFERENCES "public"."application_questions"("organization_id","project_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "application_documents" ADD CONSTRAINT "application_documents_application_fk" FOREIGN KEY ("organization_id","application_id") REFERENCES "public"."applications"("organization_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "application_documents" ADD CONSTRAINT "application_documents_uploader_fk" FOREIGN KEY ("organization_id","uploaded_by_user_id") REFERENCES "public"."organization_memberships"("organization_id","user_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "application_profile_snapshot_documents" ADD CONSTRAINT "profile_snapshot_documents_snapshot_fk" FOREIGN KEY ("organization_id","application_id","snapshot_id") REFERENCES "public"."application_profile_snapshots"("organization_id","application_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "application_profile_snapshots" ADD CONSTRAINT "application_profile_snapshots_application_fk" FOREIGN KEY ("organization_id","application_id") REFERENCES "public"."applications"("organization_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "application_profile_snapshots" ADD CONSTRAINT "application_profile_snapshots_creator_fk" FOREIGN KEY ("organization_id","created_by_user_id") REFERENCES "public"."organization_memberships"("organization_id","user_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "application_questions" ADD CONSTRAINT "application_questions_project_fk" FOREIGN KEY ("organization_id","project_id") REFERENCES "public"."recruitment_projects"("organization_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "application_answers_application_idx" ON "application_answers" USING btree ("organization_id","application_id");--> statement-breakpoint
CREATE INDEX "application_documents_application_idx" ON "application_documents" USING btree ("organization_id","application_id","created_at");--> statement-breakpoint
CREATE INDEX "profile_snapshot_documents_document_idx" ON "application_profile_snapshot_documents" USING btree ("organization_id","application_id","document_id");--> statement-breakpoint
CREATE INDEX "application_profile_snapshots_app_idx" ON "application_profile_snapshots" USING btree ("organization_id","application_id","version");--> statement-breakpoint
CREATE INDEX "application_questions_project_idx" ON "application_questions" USING btree ("organization_id","project_id","display_order");--> statement-breakpoint
CREATE FUNCTION "reject_historical_record_update"() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'historical records are immutable' USING ERRCODE = '55000'; END; $$;
--> statement-breakpoint
CREATE TRIGGER "application_documents_immutable_trg" BEFORE UPDATE ON "application_documents" FOR EACH ROW EXECUTE FUNCTION "reject_historical_record_update"();
--> statement-breakpoint
CREATE TRIGGER "application_answers_immutable_trg" BEFORE UPDATE ON "application_answers" FOR EACH ROW EXECUTE FUNCTION "reject_historical_record_update"();
--> statement-breakpoint
CREATE TRIGGER "application_profile_snapshots_immutable_trg" BEFORE UPDATE ON "application_profile_snapshots" FOR EACH ROW EXECUTE FUNCTION "reject_historical_record_update"();
--> statement-breakpoint
CREATE TRIGGER "profile_snapshot_documents_immutable_trg" BEFORE UPDATE ON "application_profile_snapshot_documents" FOR EACH ROW EXECUTE FUNCTION "reject_historical_record_update"();
