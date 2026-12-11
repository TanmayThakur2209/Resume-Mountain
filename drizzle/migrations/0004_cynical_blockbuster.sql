CREATE TYPE "public"."audit_actor_type" AS ENUM('user', 'system');--> statement-breakpoint
CREATE TYPE "public"."audit_event_type" AS ENUM('auth.login_succeeded', 'auth.login_failed', 'auth.logout', 'auth.session_revoked', 'organization.membership_created');--> statement-breakpoint
CREATE TABLE "audit_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid,
	"actor_type" "audit_actor_type" NOT NULL,
	"actor_user_id" uuid,
	"event_type" "audit_event_type" NOT NULL,
	"resource_type" varchar(64) NOT NULL,
	"resource_id" uuid,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"request_id" varchar(128),
	CONSTRAINT "audit_events_org_id_uq" UNIQUE("organization_id","id"),
	CONSTRAINT "audit_events_actor_scope_ck" CHECK (("audit_events"."actor_type" = 'system' and "audit_events"."actor_user_id" is null) or ("audit_events"."actor_type" = 'user' and "audit_events"."actor_user_id" is not null and "audit_events"."organization_id" is not null)),
	CONSTRAINT "audit_events_resource_ck" CHECK (("audit_events"."event_type" = 'auth.login_failed' and "audit_events"."organization_id" is null and "audit_events"."resource_id" is null) or ("audit_events"."event_type" <> 'auth.login_failed' and "audit_events"."organization_id" is not null and "audit_events"."resource_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "auth_sessions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"token_digest" char(64) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "auth_sessions_org_id_uq" UNIQUE("organization_id","id"),
	CONSTRAINT "auth_sessions_token_digest_uq" UNIQUE("token_digest"),
	CONSTRAINT "auth_sessions_token_digest_ck" CHECK ("auth_sessions"."token_digest" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "auth_sessions_expiration_ck" CHECK ("auth_sessions"."expires_at" > "auth_sessions"."created_at")
);
--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_organization_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_actor_membership_fk" FOREIGN KEY ("organization_id","actor_user_id") REFERENCES "public"."organization_memberships"("organization_id","user_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_membership_fk" FOREIGN KEY ("organization_id","user_id") REFERENCES "public"."organization_memberships"("organization_id","user_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "audit_events_org_time_idx" ON "audit_events" USING btree ("organization_id","occurred_at","id");--> statement-breakpoint
CREATE INDEX "audit_events_actor_time_idx" ON "audit_events" USING btree ("organization_id","actor_user_id","occurred_at");--> statement-breakpoint
CREATE INDEX "audit_events_resource_idx" ON "audit_events" USING btree ("organization_id","resource_type","resource_id");--> statement-breakpoint
CREATE INDEX "audit_events_type_time_idx" ON "audit_events" USING btree ("organization_id","event_type","occurred_at");--> statement-breakpoint
CREATE INDEX "audit_events_time_idx" ON "audit_events" USING btree ("occurred_at");--> statement-breakpoint
CREATE INDEX "auth_sessions_org_user_active_idx" ON "auth_sessions" USING btree ("organization_id","user_id","revoked_at");--> statement-breakpoint
CREATE INDEX "auth_sessions_expiration_idx" ON "auth_sessions" USING btree ("expires_at");
--> statement-breakpoint
CREATE FUNCTION "validate_audit_resource_scope"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.event_type IN ('auth.login_succeeded', 'auth.logout', 'auth.session_revoked') THEN
    IF NEW.resource_type <> 'auth_session' OR NOT EXISTS (
      SELECT 1 FROM "auth_sessions" s WHERE s.id = NEW.resource_id AND s.organization_id = NEW.organization_id
    ) THEN
      RAISE EXCEPTION 'audit resource is missing or belongs to another organization' USING ERRCODE = '23503';
    END IF;
  ELSIF NEW.event_type = 'organization.membership_created' THEN
    IF NEW.resource_type <> 'organization_membership' OR NOT EXISTS (
      SELECT 1 FROM "organization_memberships" m WHERE m.id = NEW.resource_id AND m.organization_id = NEW.organization_id
    ) THEN
      RAISE EXCEPTION 'audit resource is missing or belongs to another organization' USING ERRCODE = '23503';
    END IF;
  ELSIF NEW.event_type = 'auth.login_failed' THEN
    IF NEW.resource_type <> 'login_attempt' OR NEW.organization_id IS NOT NULL OR NEW.resource_id IS NOT NULL THEN
      RAISE EXCEPTION 'unauthenticated login events cannot reference tenant resources' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "audit_events_resource_scope_trg" BEFORE INSERT ON "audit_events" FOR EACH ROW EXECUTE FUNCTION "validate_audit_resource_scope"();
--> statement-breakpoint
CREATE TRIGGER "audit_events_immutable_trg" BEFORE UPDATE OR DELETE ON "audit_events" FOR EACH ROW EXECUTE FUNCTION "reject_historical_record_update"();
