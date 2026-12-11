CREATE TYPE "public"."evaluation_batch_status" AS ENUM('queued', 'running', 'completed', 'partially_completed', 'failed');--> statement-breakpoint
CREATE TYPE "public"."evaluation_item_status" AS ENUM('queued', 'processing', 'retryable_failure', 'completed', 'failed');--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'evaluation.rubric_version_created';--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'evaluation.batch_started';--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'evaluation.batch_retried';--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'evaluation.run_completed';--> statement-breakpoint
ALTER TYPE "public"."audit_event_type" ADD VALUE 'evaluation.run_failed';--> statement-breakpoint
CREATE TABLE "evaluation_batch_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	"application_id" uuid NOT NULL,
	"profile_snapshot_id" uuid NOT NULL,
	"profile_version" integer NOT NULL,
	"status" "evaluation_item_status" DEFAULT 'queued' NOT NULL,
	"attempt_count" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 3 NOT NULL,
	"available_at" timestamp with time zone DEFAULT now() NOT NULL,
	"lease_owner" uuid,
	"lease_expires_at" timestamp with time zone,
	"last_error_code" varchar(64),
	"last_error_message" varchar(500),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "evaluation_batch_items_org_id_uq" UNIQUE("organization_id","id"),
	CONSTRAINT "evaluation_batch_items_batch_application_uq" UNIQUE("organization_id","batch_id","application_id"),
	CONSTRAINT "evaluation_batch_items_composite_uq" UNIQUE("organization_id","project_id","batch_id","application_id","id"),
	CONSTRAINT "evaluation_batch_items_profile_version_ck" CHECK ("evaluation_batch_items"."profile_version" > 0),
	CONSTRAINT "evaluation_batch_items_attempts_ck" CHECK ("evaluation_batch_items"."attempt_count" >= 0 and "evaluation_batch_items"."max_attempts" between 1 and 10)
);
--> statement-breakpoint
CREATE TABLE "evaluation_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"requested_by_user_id" uuid NOT NULL,
	"idempotency_key" uuid NOT NULL,
	"request_hash" varchar(64) NOT NULL,
	"project_configuration_version" integer NOT NULL,
	"project_configuration_snapshot" jsonb NOT NULL,
	"rubric_version" integer NOT NULL,
	"rubric_snapshot" jsonb NOT NULL,
	"status" "evaluation_batch_status" DEFAULT 'queued' NOT NULL,
	"selected_count" integer NOT NULL,
	"model_id" varchar(120) NOT NULL,
	"prompt_version" varchar(120) NOT NULL,
	"scoring_version" varchar(120) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "evaluation_batches_org_id_uq" UNIQUE("organization_id","id"),
	CONSTRAINT "evaluation_batches_project_id_uq" UNIQUE("organization_id","project_id","id"),
	CONSTRAINT "evaluation_batches_idempotency_uq" UNIQUE("organization_id","project_id","idempotency_key"),
	CONSTRAINT "evaluation_batches_selected_count_ck" CHECK ("evaluation_batches"."selected_count" between 1 and 100),
	CONSTRAINT "evaluation_batches_request_hash_ck" CHECK ("evaluation_batches"."request_hash" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
CREATE TABLE "evaluation_rubric_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"rubric" jsonb NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "evaluation_rubric_version_uq" UNIQUE("organization_id","project_id","version"),
	CONSTRAINT "evaluation_rubric_id_uq" UNIQUE("organization_id","project_id","id"),
	CONSTRAINT "evaluation_rubric_version_ck" CHECK ("evaluation_rubric_versions"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE "evaluation_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	"batch_item_id" uuid NOT NULL,
	"application_id" uuid NOT NULL,
	"profile_snapshot_id" uuid NOT NULL,
	"profile_version" integer NOT NULL,
	"rubric_version" integer NOT NULL,
	"previous_run_id" uuid,
	"project_configuration_snapshot" jsonb NOT NULL,
	"rubric_snapshot" jsonb NOT NULL,
	"result" jsonb NOT NULL,
	"model_id" varchar(120) NOT NULL,
	"prompt_version" varchar(120) NOT NULL,
	"scoring_version" varchar(120) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "evaluation_runs_org_app_id_uq" UNIQUE("organization_id","application_id","id"),
	CONSTRAINT "evaluation_runs_batch_application_uq" UNIQUE("organization_id","batch_id","application_id"),
	CONSTRAINT "evaluation_runs_profile_version_ck" CHECK ("evaluation_runs"."profile_version" > 0),
	CONSTRAINT "evaluation_runs_previous_not_self_ck" CHECK ("evaluation_runs"."previous_run_id" is null or "evaluation_runs"."previous_run_id" <> "evaluation_runs"."id")
);
--> statement-breakpoint
ALTER TABLE "evaluation_batch_items" ADD CONSTRAINT "evaluation_batch_items_batch_fk" FOREIGN KEY ("organization_id","project_id","batch_id") REFERENCES "public"."evaluation_batches"("organization_id","project_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "evaluation_batch_items" ADD CONSTRAINT "evaluation_batch_items_application_fk" FOREIGN KEY ("organization_id","project_id","application_id") REFERENCES "public"."applications"("organization_id","project_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "evaluation_batch_items" ADD CONSTRAINT "evaluation_batch_items_profile_fk" FOREIGN KEY ("organization_id","application_id","profile_snapshot_id") REFERENCES "public"."application_profile_snapshots"("organization_id","application_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "evaluation_batches" ADD CONSTRAINT "evaluation_batches_project_fk" FOREIGN KEY ("organization_id","project_id") REFERENCES "public"."recruitment_projects"("organization_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "evaluation_batches" ADD CONSTRAINT "evaluation_batches_requester_fk" FOREIGN KEY ("organization_id","requested_by_user_id") REFERENCES "public"."organization_memberships"("organization_id","user_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "evaluation_batches" ADD CONSTRAINT "evaluation_batches_config_fk" FOREIGN KEY ("organization_id","project_id","project_configuration_version") REFERENCES "public"."project_configuration_versions"("organization_id","project_id","version") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "evaluation_batches" ADD CONSTRAINT "evaluation_batches_rubric_fk" FOREIGN KEY ("organization_id","project_id","rubric_version") REFERENCES "public"."evaluation_rubric_versions"("organization_id","project_id","version") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "evaluation_rubric_versions" ADD CONSTRAINT "evaluation_rubric_project_fk" FOREIGN KEY ("organization_id","project_id") REFERENCES "public"."recruitment_projects"("organization_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "evaluation_rubric_versions" ADD CONSTRAINT "evaluation_rubric_creator_fk" FOREIGN KEY ("organization_id","created_by_user_id") REFERENCES "public"."organization_memberships"("organization_id","user_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "evaluation_runs" ADD CONSTRAINT "evaluation_runs_batch_fk" FOREIGN KEY ("organization_id","project_id","batch_id") REFERENCES "public"."evaluation_batches"("organization_id","project_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "evaluation_runs" ADD CONSTRAINT "evaluation_runs_item_fk" FOREIGN KEY ("organization_id","project_id","batch_id","application_id","batch_item_id") REFERENCES "public"."evaluation_batch_items"("organization_id","project_id","batch_id","application_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "evaluation_runs" ADD CONSTRAINT "evaluation_runs_application_fk" FOREIGN KEY ("organization_id","project_id","application_id") REFERENCES "public"."applications"("organization_id","project_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "evaluation_runs" ADD CONSTRAINT "evaluation_runs_profile_fk" FOREIGN KEY ("organization_id","application_id","profile_snapshot_id") REFERENCES "public"."application_profile_snapshots"("organization_id","application_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "evaluation_runs" ADD CONSTRAINT "evaluation_runs_previous_fk" FOREIGN KEY ("organization_id","application_id","previous_run_id") REFERENCES "public"."evaluation_runs"("organization_id","application_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "evaluation_batch_items_claim_idx" ON "evaluation_batch_items" USING btree ("status","available_at","created_at");--> statement-breakpoint
CREATE INDEX "evaluation_batch_items_batch_idx" ON "evaluation_batch_items" USING btree ("organization_id","batch_id","status");--> statement-breakpoint
CREATE INDEX "evaluation_batches_queue_idx" ON "evaluation_batches" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "evaluation_batches_project_idx" ON "evaluation_batches" USING btree ("organization_id","project_id","created_at");--> statement-breakpoint
CREATE INDEX "evaluation_rubric_project_idx" ON "evaluation_rubric_versions" USING btree ("organization_id","project_id","version");--> statement-breakpoint
CREATE INDEX "evaluation_runs_application_history_idx" ON "evaluation_runs" USING btree ("organization_id","application_id","created_at");CREATE OR REPLACE FUNCTION protect_evaluation_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'evaluation_runs' OR TG_TABLE_NAME = 'evaluation_rubric_versions' THEN
    RAISE EXCEPTION 'immutable evaluation history cannot be changed' USING ERRCODE = '55000';
  END IF;
  IF TG_TABLE_NAME = 'evaluation_batches' AND TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'evaluation batches cannot be deleted' USING ERRCODE = '55000';
  END IF;
  IF TG_TABLE_NAME = 'evaluation_batches' AND (
    NEW.organization_id IS DISTINCT FROM OLD.organization_id OR NEW.project_id IS DISTINCT FROM OLD.project_id OR
    NEW.requested_by_user_id IS DISTINCT FROM OLD.requested_by_user_id OR NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key OR
    NEW.request_hash IS DISTINCT FROM OLD.request_hash OR NEW.project_configuration_version IS DISTINCT FROM OLD.project_configuration_version OR
    NEW.project_configuration_snapshot IS DISTINCT FROM OLD.project_configuration_snapshot OR NEW.rubric_version IS DISTINCT FROM OLD.rubric_version OR
    NEW.rubric_snapshot IS DISTINCT FROM OLD.rubric_snapshot OR NEW.selected_count IS DISTINCT FROM OLD.selected_count OR
    NEW.model_id IS DISTINCT FROM OLD.model_id OR NEW.prompt_version IS DISTINCT FROM OLD.prompt_version OR NEW.scoring_version IS DISTINCT FROM OLD.scoring_version
  ) THEN RAISE EXCEPTION 'evaluation batch snapshots are immutable' USING ERRCODE = '55000'; END IF;
  IF TG_TABLE_NAME = 'evaluation_batch_items' AND TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'evaluation batch items cannot be deleted' USING ERRCODE = '55000';
  END IF;
  IF TG_TABLE_NAME = 'evaluation_batch_items' AND (
    NEW.organization_id IS DISTINCT FROM OLD.organization_id OR NEW.project_id IS DISTINCT FROM OLD.project_id OR
    NEW.batch_id IS DISTINCT FROM OLD.batch_id OR NEW.application_id IS DISTINCT FROM OLD.application_id OR
    NEW.profile_snapshot_id IS DISTINCT FROM OLD.profile_snapshot_id OR NEW.profile_version IS DISTINCT FROM OLD.profile_version
  ) THEN RAISE EXCEPTION 'evaluation batch input snapshots are immutable' USING ERRCODE = '55000'; END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;--> statement-breakpoint
CREATE TRIGGER evaluation_runs_immutable BEFORE UPDATE OR DELETE ON evaluation_runs FOR EACH ROW EXECUTE FUNCTION protect_evaluation_history();--> statement-breakpoint
CREATE TRIGGER evaluation_rubric_versions_immutable BEFORE UPDATE OR DELETE ON evaluation_rubric_versions FOR EACH ROW EXECUTE FUNCTION protect_evaluation_history();--> statement-breakpoint
CREATE TRIGGER evaluation_batches_snapshots_immutable BEFORE UPDATE OR DELETE ON evaluation_batches FOR EACH ROW EXECUTE FUNCTION protect_evaluation_history();--> statement-breakpoint
CREATE TRIGGER evaluation_batch_items_snapshots_immutable BEFORE UPDATE OR DELETE ON evaluation_batch_items FOR EACH ROW EXECUTE FUNCTION protect_evaluation_history();
