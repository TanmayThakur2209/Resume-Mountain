DROP INDEX "application_shortlists_project_active_idx";--> statement-breakpoint
CREATE INDEX "application_shortlists_project_active_idx" ON "application_shortlists" USING btree ("organization_id","project_id","is_active","added_at");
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
  END IF;
  RETURN NEW;
END;
$$;
