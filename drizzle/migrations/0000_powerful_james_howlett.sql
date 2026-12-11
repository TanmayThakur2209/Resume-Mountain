CREATE TYPE "public"."organization_status" AS ENUM('active', 'suspended', 'closed');--> statement-breakpoint
CREATE TYPE "public"."user_status" AS ENUM('active', 'suspended', 'disabled');--> statement-breakpoint
CREATE TYPE "public"."organization_membership_role" AS ENUM('owner', 'admin', 'manager');--> statement-breakpoint
CREATE TYPE "public"."organization_membership_status" AS ENUM('invited', 'active', 'suspended', 'removed');--> statement-breakpoint
CREATE TYPE "public"."recruitment_mode" AS ENUM('public', 'private');--> statement-breakpoint
CREATE TYPE "public"."recruitment_project_status" AS ENUM('draft', 'active', 'on_hold', 'closed', 'archived');--> statement-breakpoint
CREATE TYPE "public"."project_membership_role" AS ENUM('project_manager', 'reviewer', 'viewer');--> statement-breakpoint
CREATE TYPE "public"."project_membership_status" AS ENUM('invited', 'active', 'suspended', 'removed');--> statement-breakpoint
CREATE TYPE "public"."application_source" AS ENUM('public_application', 'private_upload', 'manager_added');--> statement-breakpoint
CREATE TYPE "public"."application_status" AS ENUM('received', 'in_review', 'shortlisted', 'interviewing', 'offered', 'hired', 'rejected', 'withdrawn');--> statement-breakpoint
CREATE TABLE "organizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(200) NOT NULL,
	"slug" varchar(80) NOT NULL,
	"status" "organization_status" DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organizations_name_nonempty_ck" CHECK (length(trim("organizations"."name")) > 0),
	CONSTRAINT "organizations_slug_format_ck" CHECK ("organizations"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" varchar(320) NOT NULL,
	"display_name" varchar(200) NOT NULL,
	"status" "user_status" DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_normalized_ck" CHECK ("users"."email" = lower("users"."email")),
	CONSTRAINT "users_email_nonempty_ck" CHECK (length(trim("users"."email")) > 0),
	CONSTRAINT "users_display_name_nonempty_ck" CHECK (length(trim("users"."display_name")) > 0)
);
--> statement-breakpoint
CREATE TABLE "organization_memberships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "organization_membership_role" NOT NULL,
	"status" "organization_membership_status" DEFAULT 'invited' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organization_memberships_org_user_uq" UNIQUE("organization_id","user_id"),
	CONSTRAINT "organization_memberships_role_ck" CHECK ("organization_memberships"."role" in ('owner', 'admin', 'manager'))
);
--> statement-breakpoint
CREATE TABLE "recruitment_projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" varchar(200) NOT NULL,
	"description" text,
	"recruitment_mode" "recruitment_mode" NOT NULL,
	"status" "recruitment_project_status" DEFAULT 'draft' NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recruitment_projects_org_id_uq" UNIQUE("organization_id","id"),
	CONSTRAINT "recruitment_projects_name_nonempty_ck" CHECK (length(trim("recruitment_projects"."name")) > 0)
);
--> statement-breakpoint
CREATE TABLE "project_memberships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "project_membership_role" NOT NULL,
	"status" "project_membership_status" DEFAULT 'invited' NOT NULL,
	"assigned_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_memberships_role_ck" CHECK ("project_memberships"."role" in ('project_manager', 'reviewer', 'viewer'))
);
--> statement-breakpoint
CREATE TABLE "candidates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "candidates_org_id_uq" UNIQUE("organization_id","id")
);
--> statement-breakpoint
CREATE TABLE "applications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"candidate_id" uuid NOT NULL,
	"status" "application_status" DEFAULT 'received' NOT NULL,
	"source" "application_source" NOT NULL,
	"applied_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "organization_memberships" ADD CONSTRAINT "organization_memberships_organization_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "organization_memberships" ADD CONSTRAINT "organization_memberships_user_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "recruitment_projects" ADD CONSTRAINT "recruitment_projects_organization_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "recruitment_projects" ADD CONSTRAINT "recruitment_projects_creator_membership_fk" FOREIGN KEY ("organization_id","created_by_user_id") REFERENCES "public"."organization_memberships"("organization_id","user_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "project_memberships" ADD CONSTRAINT "project_memberships_project_fk" FOREIGN KEY ("organization_id","project_id") REFERENCES "public"."recruitment_projects"("organization_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "project_memberships" ADD CONSTRAINT "project_memberships_org_member_fk" FOREIGN KEY ("organization_id","user_id") REFERENCES "public"."organization_memberships"("organization_id","user_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "project_memberships" ADD CONSTRAINT "project_memberships_assigned_by_member_fk" FOREIGN KEY ("organization_id","assigned_by_user_id") REFERENCES "public"."organization_memberships"("organization_id","user_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "candidates" ADD CONSTRAINT "candidates_organization_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_project_tenant_fk" FOREIGN KEY ("organization_id","project_id") REFERENCES "public"."recruitment_projects"("organization_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_candidate_tenant_fk" FOREIGN KEY ("organization_id","candidate_id") REFERENCES "public"."candidates"("organization_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "organizations_slug_uq" ON "organizations" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_normalized_uq" ON "users" USING btree (lower("email"));--> statement-breakpoint
CREATE INDEX "organization_memberships_user_idx" ON "organization_memberships" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "organization_memberships_org_status_idx" ON "organization_memberships" USING btree ("organization_id","status");--> statement-breakpoint
CREATE INDEX "recruitment_projects_org_status_idx" ON "recruitment_projects" USING btree ("organization_id","status");--> statement-breakpoint
CREATE INDEX "recruitment_projects_org_created_idx" ON "recruitment_projects" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "project_memberships_org_project_user_uq" ON "project_memberships" USING btree ("organization_id","project_id","user_id");--> statement-breakpoint
CREATE INDEX "project_memberships_org_project_status_idx" ON "project_memberships" USING btree ("organization_id","project_id","status");--> statement-breakpoint
CREATE INDEX "project_memberships_org_user_idx" ON "project_memberships" USING btree ("organization_id","user_id");--> statement-breakpoint
CREATE INDEX "candidates_org_created_idx" ON "candidates" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "applications_org_project_candidate_uq" ON "applications" USING btree ("organization_id","project_id","candidate_id");--> statement-breakpoint
CREATE INDEX "applications_org_status_applied_idx" ON "applications" USING btree ("organization_id","status","applied_at");--> statement-breakpoint
CREATE INDEX "applications_project_status_applied_idx" ON "applications" USING btree ("organization_id","project_id","status","applied_at");--> statement-breakpoint
CREATE INDEX "applications_candidate_idx" ON "applications" USING btree ("organization_id","candidate_id");