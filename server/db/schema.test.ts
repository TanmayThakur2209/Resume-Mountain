import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { parseDatabaseConfig } from "./config.ts";

function postgresErrorCode(error: unknown, code: string, constraint?: string): boolean {
  if (typeof error !== "object" || error === null || !("code" in error)) return false;
  const pgError = error as { code?: unknown; constraint?: unknown };
  return pgError.code === code && (constraint === undefined || pgError.constraint === constraint);
}

const databaseUrl = process.env.DATABASE_URL;

test("core recruitment schema enforces identity, membership and tenant constraints", {
  skip: databaseUrl ? false : "requires local PostgreSQL; set DATABASE_URL and apply db:migrate",
}, async () => {
  const pool = new Pool({ connectionString: parseDatabaseConfig().connectionString, max: 2 });
  const organizationA = randomUUID();
  const organizationB = randomUUID();
  const ownerA = randomUUID();
  const managerA = randomUUID();
  const ownerB = randomUUID();
  const projectA1 = randomUUID();
  const projectA2 = randomUUID();
  const projectB = randomUUID();
  const candidateA = randomUUID();
  const candidateB = randomUUID();
  const applicationA1 = randomUUID();
  const applicationA2 = randomUUID();
  const questionA1 = randomUUID();
  const documentA1 = randomUUID();
  const documentA2 = randomUUID();
  const snapshotA1v1 = randomUUID();
  const snapshotA1v2 = randomUUID();
  const processingJobA1 = randomUUID();
  const processingPageA1 = randomUUID();
  const fixtureOrganizations = [organizationA, organizationB];

  try {
    await pool.query("INSERT INTO organizations (id, name, slug) VALUES ($1, $2, $3), ($4, $5, $6)", [
      organizationA, "Fixture Organization A", `rm-test-${organizationA}`,
      organizationB, "Fixture Organization B", `rm-test-${organizationB}`,
    ]);
    await assert.rejects(
      pool.query("INSERT INTO organizations (name, slug) VALUES ('Duplicate slug', $1)", [`rm-test-${organizationA}`]),
      (error: unknown) => postgresErrorCode(error, "23505", "organizations_slug_uq"),
      "organization slugs are unique",
    );
    await pool.query("INSERT INTO users (id, email, display_name) VALUES ($1, $2, $3), ($4, $5, $6), ($7, $8, $9)", [
      ownerA, `owner-${ownerA}@example.test`, "Owner A",
      managerA, `manager-${managerA}@example.test`, "Manager A",
      ownerB, `owner-${ownerB}@example.test`, "Owner B",
    ]);
    await pool.query("INSERT INTO organization_memberships (organization_id, user_id, role, status) VALUES ($1, $2, 'owner', 'active'), ($1, $3, 'manager', 'active'), ($4, $5, 'owner', 'active')", [
      organizationA, ownerA, managerA, organizationB, ownerB,
    ]);
    await pool.query("INSERT INTO organization_memberships (organization_id, user_id, role, status) VALUES ($1, $2, 'manager', 'active')", [organizationB, ownerA]);
    const ownerMemberships = await pool.query("SELECT organization_id FROM organization_memberships WHERE user_id = $1", [ownerA]);
    assert.equal(ownerMemberships.rowCount, 2, "a user can belong to multiple organizations");

    await assert.rejects(
      pool.query("INSERT INTO organization_memberships (organization_id, user_id, role) VALUES ($1, $2, 'manager')", [organizationA, ownerA]),
      (error: unknown) => postgresErrorCode(error, "23505", "organization_memberships_org_user_uq"),
      "a user has only one organization membership per tenant",
    );
    await assert.rejects(
      pool.query("INSERT INTO organization_memberships (organization_id, user_id, role) VALUES ($1, $2, 'superadmin')", [organizationA, randomUUID()]),
      (error: unknown) => postgresErrorCode(error, "22P02"),
      "organization membership roles are typed and restricted",
    );
    await assert.rejects(
      pool.query("INSERT INTO users (email, display_name) VALUES ($1, 'Duplicate email')", [`owner-${ownerA}@example.test`]),
      (error: unknown) => postgresErrorCode(error, "23505", "users_email_normalized_uq"),
      "normalized email identity is globally unique",
    );
    await assert.rejects(
      pool.query("INSERT INTO users (email, display_name) VALUES ($1, 'Unnormalized email')", [`UPPER-${ownerA}@EXAMPLE.TEST`]),
      (error: unknown) => postgresErrorCode(error, "23514", "users_email_normalized_ck"),
      "email identities must be stored in normalized lowercase form",
    );

    await pool.query("INSERT INTO recruitment_projects (id, organization_id, name, recruitment_mode, created_by_user_id) VALUES ($1, $2, 'Project A1', 'public', $3), ($4, $2, 'Project A2', 'private', $3), ($5, $6, 'Project B', 'private', $7)", [
      projectA1, organizationA, ownerA, projectA2, projectB, organizationB, ownerB,
    ]);
    await assert.rejects(
      pool.query("INSERT INTO recruitment_projects (organization_id, name, recruitment_mode, created_by_user_id) VALUES ($1, 'Invalid creator', 'private', $2)", [organizationA, ownerB]),
      (error: unknown) => postgresErrorCode(error, "23503", "recruitment_projects_creator_membership_fk"),
      "a project creator must belong to that organization",
    );
    await assert.rejects(
      pool.query("INSERT INTO recruitment_projects (organization_id, name, recruitment_mode, status, created_by_user_id) VALUES ($1, 'Invalid mode', 'hybrid', 'draft', $2)", [organizationA, ownerA]),
      (error: unknown) => postgresErrorCode(error, "22P02"),
      "recruitment modes are typed",
    );
    await assert.rejects(
      pool.query("INSERT INTO recruitment_projects (organization_id, name, recruitment_mode, status, created_by_user_id) VALUES ($1, 'Invalid status', 'private', 'deleted', $2)", [organizationA, ownerA]),
      (error: unknown) => postgresErrorCode(error, "22P02"),
      "project lifecycle statuses are typed",
    );

    await pool.query("INSERT INTO project_memberships (organization_id, project_id, user_id, role, status, assigned_by_user_id) VALUES ($1, $2, $3, 'reviewer', 'active', $4)", [
      organizationA, projectA1, managerA, ownerA,
    ]);
    await assert.rejects(
      pool.query("INSERT INTO project_memberships (organization_id, project_id, user_id, role, assigned_by_user_id) VALUES ($1, $2, $3, 'project_manager', $3)", [organizationA, projectA2, managerA]),
      (error: unknown) => typeof error === "object" && error !== null && "code" in error && error.code === "23514" && "message" in error && error.message === "project members cannot assign themselves",
      "a manager cannot assign themselves a project role",
    );
    await assert.rejects(
      pool.query("INSERT INTO project_memberships (organization_id, project_id, user_id, role, assigned_by_user_id) VALUES ($1, $2, $3, 'viewer', $4)", [organizationA, projectA1, managerA, ownerA]),
      (error: unknown) => postgresErrorCode(error, "23505", "project_memberships_org_project_user_uq"),
      "duplicate project membership is rejected",
    );
    await assert.rejects(
      pool.query("INSERT INTO project_memberships (organization_id, project_id, user_id, role, assigned_by_user_id) VALUES ($1, $2, $3, 'viewer', $4)", [organizationA, projectA1, ownerB, ownerA]),
      (error: unknown) => postgresErrorCode(error, "23503", "project_memberships_org_member_fk"),
      "a project member must have an organization membership in the same tenant",
    );
    await assert.rejects(
      pool.query("INSERT INTO project_memberships (organization_id, project_id, user_id, role, assigned_by_user_id) VALUES ($1, $2, $3, 'viewer', $4)", [organizationB, projectA1, ownerB, ownerA]),
      (error: unknown) => postgresErrorCode(error, "23503", "project_memberships_project_fk"),
      "a project membership cannot reference another tenant's project",
    );
    await assert.rejects(
      pool.query("INSERT INTO project_memberships (organization_id, project_id, user_id, role, assigned_by_user_id) VALUES ($1, $2, $3, 'viewer', $4)", [organizationA, projectA2, managerA, ownerB]),
      (error: unknown) => postgresErrorCode(error, "23503", "project_memberships_assigned_by_member_fk"),
      "project role grantors must be organization members",
    );
    await assert.rejects(
      pool.query("INSERT INTO project_memberships (organization_id, project_id, user_id, role, assigned_by_user_id) VALUES ($1, $2, $3, 'administrator', $4)", [organizationA, projectA2, managerA, ownerA]),
      (error: unknown) => postgresErrorCode(error, "22P02"),
      "project membership roles are typed and restricted",
    );

    await pool.query("INSERT INTO candidates (id, organization_id) VALUES ($1, $2), ($3, $4)", [candidateA, organizationA, candidateB, organizationB]);
    await pool.query("INSERT INTO applications (id, organization_id, project_id, candidate_id, source) VALUES ($1, $2, $3, $4, 'public_application'), ($5, $2, $6, $4, 'private_upload')", [
      applicationA1, organizationA, projectA1, candidateA, applicationA2, projectA2,
    ]);
    const applications = await pool.query("SELECT id, source FROM applications WHERE organization_id = $1 AND candidate_id = $2 ORDER BY id", [organizationA, candidateA]);
    assert.equal(applications.rowCount, 2, "one tenant-scoped candidate can apply to different projects via both intake paths");
    assert.deepEqual(new Set(applications.rows.map((row: { source: string }) => row.source)), new Set(["public_application", "private_upload"]));

    await pool.query("INSERT INTO application_questions (id, organization_id, project_id, question_text, question_type, required, display_order, options) VALUES ($1, $2, $3, 'Why this role?', 'short_text', true, 0, NULL)", [questionA1, organizationA, projectA1]);
    await assert.rejects(
      pool.query("INSERT INTO application_questions (organization_id, project_id, question_text, question_type, required, display_order, options) VALUES ($1, $2, 'Bad options', 'boolean', false, 1, '[]'::jsonb)", [organizationA, projectA1]),
      (error: unknown) => postgresErrorCode(error, "23514", "application_questions_options_ck"),
      "question options must match the question type",
    );
    await pool.query("INSERT INTO application_documents (id, organization_id, application_id, document_type, original_filename, storage_key, mime_type, file_size_bytes, sha256_checksum, uploaded_by_user_id) VALUES ($1, $2, $3, 'resume', 'public-resume.pdf', $4, 'application/pdf', 20, $5, $6), ($7, $2, $8, 'resume', 'private-resume.pdf', $9, 'application/pdf', 22, $10, $6)", [
      documentA1, organizationA, applicationA1, randomUUID(), "a".repeat(64), ownerA,
      documentA2, applicationA2, randomUUID(), "b".repeat(64),
    ]);
    await assert.rejects(
      pool.query("INSERT INTO application_documents (organization_id, application_id, document_type, original_filename, storage_key, mime_type, file_size_bytes, sha256_checksum) VALUES ($1, $2, 'resume', 'wrong-tenant.pdf', $3, 'application/pdf', 10, $4)", [organizationB, applicationA1, randomUUID(), "d".repeat(64)]),
      (error: unknown) => postgresErrorCode(error, "23503", "application_documents_application_fk"),
      "a document cannot reference an application from another tenant",
    );
    await pool.query("INSERT INTO document_processing_jobs (id, organization_id, project_id, application_id, document_id, requested_by_user_id, idempotency_key, pipeline_version, status, stage) VALUES ($1, $2, $3, $4, $5, $6, $7, 'resume-pipeline-test', 'completed', 'completed')", [processingJobA1, organizationA, projectA1, applicationA1, documentA1, ownerA, `test:${processingJobA1}`]);
    await pool.query("INSERT INTO document_processing_pages (id, organization_id, project_id, application_id, document_id, processing_job_id, attempt_number, page_number, status, extraction_method, original_text, normalized_text) VALUES ($1, $2, $3, $4, $5, $6, 1, 1, 'digital_text', 'pdf_text', 'Synthetic source', 'Synthetic source')", [processingPageA1, organizationA, projectA1, applicationA1, documentA1, processingJobA1]);
    await assert.rejects(pool.query("UPDATE document_processing_pages SET normalized_text = 'changed' WHERE id = $1", [processingPageA1]), (error: unknown) => postgresErrorCode(error, "55000"), "page extraction rows are immutable");
    await assert.rejects(pool.query("INSERT INTO document_processing_jobs (organization_id, project_id, application_id, document_id, idempotency_key, pipeline_version) VALUES ($1, $2, $3, $4, $5, 'test')", [organizationA, projectA2, applicationA1, documentA1, `wrong:${processingJobA1}`]), (error: unknown) => postgresErrorCode(error, "23503"), "processing job cannot cross application projects");
    await pool.query("INSERT INTO application_answers (organization_id, project_id, application_id, question_id, question_text_snapshot, question_type_snapshot, answer_value) VALUES ($1, $2, $3, $4, 'Why this role?', 'short_text', $5::jsonb)", [organizationA, projectA1, applicationA1, questionA1, JSON.stringify("First application answer")]);
    await assert.rejects(
      pool.query("INSERT INTO application_answers (organization_id, project_id, application_id, question_id, question_text_snapshot, question_type_snapshot, answer_value) VALUES ($1, $2, $3, $4, 'Why this role?', 'short_text', $5::jsonb)", [organizationA, projectA1, applicationA1, questionA1, JSON.stringify("")]),
      (error: unknown) => postgresErrorCode(error, "23505", "application_answers_once_uq"),
      "only one current answer exists for an application and question",
    );
    await assert.rejects(
      pool.query("INSERT INTO application_answers (organization_id, project_id, application_id, question_id, question_text_snapshot, question_type_snapshot, answer_value) VALUES ($1, $2, $3, $4, 'wrong project', 'short_text', $5::jsonb)", [organizationA, projectA2, applicationA2, questionA1, JSON.stringify("answer")]),
      (error: unknown) => postgresErrorCode(error, "23503", "application_answers_question_fk"),
      "a question cannot be answered by an application from another project",
    );
    await pool.query("UPDATE application_questions SET question_text = 'Edited wording' WHERE id = $1", [questionA1]);
    const preservedAnswer = await pool.query("SELECT question_text_snapshot, answer_value FROM application_answers WHERE organization_id = $1 AND application_id = $2", [organizationA, applicationA1]);
    assert.equal(preservedAnswer.rows[0]?.question_text_snapshot, "Why this role?");
    assert.equal(preservedAnswer.rows[0]?.answer_value, "First application answer");

    const profileData = { schemaVersion: 1, extractedClaims: [], verifiedFacts: [], inferences: [], missingEvidence: [], uncertainty: [] };
    await pool.query("INSERT INTO application_profile_snapshots (id, organization_id, application_id, version, profile_data, created_by_user_id, processing_job_id, pipeline_version) VALUES ($1, $2, $3, 1, $4, $5, $6, 'resume-pipeline-test')", [snapshotA1v1, organizationA, applicationA1, profileData, ownerA, processingJobA1]);
    await pool.query("INSERT INTO application_profile_snapshots (id, organization_id, application_id, version, profile_data, created_by_user_id) VALUES ($1, $2, $3, 2, $4, $5)", [snapshotA1v2, organizationA, applicationA1, profileData, ownerA]);
    await assert.rejects(pool.query("INSERT INTO application_profile_snapshots (organization_id, application_id, version, profile_data, processing_job_id) VALUES ($1, $2, 3, $3::jsonb, $4)", [organizationA, applicationA1, JSON.stringify(profileData), processingJobA1]), (error: unknown) => postgresErrorCode(error, "23505", "application_profile_snapshots_job_uq"), "one processing job cannot create duplicate profile snapshots");
    await assert.rejects(
      pool.query("INSERT INTO application_profile_snapshots (organization_id, application_id, version, profile_data) VALUES ($1, $2, 1, $3::jsonb)", [organizationA, applicationA1, JSON.stringify(profileData)]),
      (error: unknown) => postgresErrorCode(error, "23505", "application_profile_snapshots_version_uq"),
      "profile snapshot versions cannot be duplicated within one application",
    );
    await pool.query("INSERT INTO application_profile_snapshot_documents (organization_id, application_id, snapshot_id, document_id) VALUES ($1, $2, $3, $4)", [organizationA, applicationA1, snapshotA1v1, documentA1]);
    await assert.rejects(
      pool.query("INSERT INTO application_profile_snapshot_documents (organization_id, application_id, snapshot_id, document_id) VALUES ($1, $2, $3, $4)", [organizationA, applicationA1, snapshotA1v1, documentA2]),
      (error: unknown) => postgresErrorCode(error, "23503", "profile_snapshot_documents_document_fk"),
      "a profile snapshot cannot cite a document from another application",
    );
    await assert.rejects(
      pool.query("UPDATE application_profile_snapshots SET profile_data = '{}'::jsonb WHERE id = $1", [snapshotA1v1]),
      (error: unknown) => postgresErrorCode(error, "55000"),
      "profile snapshots are immutable",
    );
    await assert.rejects(
      pool.query("UPDATE application_documents SET sha256_checksum = $1 WHERE id = $2", ["c".repeat(64), documentA1]),
      (error: unknown) => postgresErrorCode(error, "55000"),
      "document checksum metadata is immutable",
    );
    await assert.rejects(
      pool.query("UPDATE application_answers SET answer_value = $1::jsonb WHERE organization_id = $2 AND application_id = $3", [JSON.stringify("changed"), organizationA, applicationA1]),
      (error: unknown) => postgresErrorCode(error, "55000"),
      "answer records preserve the original response and question snapshot",
    );

    await assert.rejects(
      pool.query("INSERT INTO applications (organization_id, project_id, candidate_id, source) VALUES ($1, $2, $3, 'manager_added')", [organizationA, projectA1, candidateA]),
      (error: unknown) => postgresErrorCode(error, "23505", "applications_org_project_candidate_uq"),
      "only one application per candidate per project is allowed",
    );
    await assert.rejects(
      pool.query("INSERT INTO applications (organization_id, project_id, candidate_id, source) VALUES ($1, $2, $3, 'public_application')", [organizationA, projectA1, candidateB]),
      (error: unknown) => postgresErrorCode(error, "23503", "applications_candidate_tenant_fk"),
      "an application cannot pair a project with a candidate from another tenant",
    );
    await assert.rejects(
      pool.query("INSERT INTO applications (organization_id, project_id, candidate_id, source) VALUES ($1, $2, $3, 'private_upload')", [organizationB, projectA1, candidateB]),
      (error: unknown) => postgresErrorCode(error, "23503", "applications_project_tenant_fk"),
      "an application cannot pair a candidate with another tenant's project",
    );
    await assert.rejects(
      pool.query("INSERT INTO applications (organization_id, project_id, candidate_id, source, status) VALUES ($1, $2, $3, 'manager_added', 'pending')", [organizationA, projectA1, randomUUID()]),
      (error: unknown) => postgresErrorCode(error, "22P02"),
      "application lifecycle statuses are typed",
    );
    await assert.rejects(
      pool.query("DELETE FROM candidates WHERE id = $1", [candidateA]),
      (error: unknown) => postgresErrorCode(error, "23503", "applications_candidate_tenant_fk"),
      "candidate identity deletion is restricted while application history exists",
    );
    await assert.rejects(
      pool.query("DELETE FROM recruitment_projects WHERE id = $1", [projectA2]),
      (error: unknown) => postgresErrorCode(error, "23503", "applications_project_tenant_fk"),
      "project deletion is restricted while application history exists",
    );
    const retainedApplications = await pool.query("SELECT id FROM applications WHERE organization_id = $1 AND candidate_id = $2", [organizationA, candidateA]);
    assert.equal(retainedApplications.rowCount, 2, "rejected deletes leave application history untouched");
    await assert.rejects(
      pool.query("DELETE FROM organizations WHERE id = $1", [organizationA]),
      (error: unknown) => postgresErrorCode(error, "23503"),
      "deleting an organization cannot silently erase its application history",
    );
  } finally {
    await pool.query("DELETE FROM application_profile_snapshot_documents WHERE organization_id = ANY($1::uuid[])", [fixtureOrganizations]);
    await pool.query("DELETE FROM application_profile_snapshots WHERE organization_id = ANY($1::uuid[])", [fixtureOrganizations]);
    await pool.query("DELETE FROM document_processing_pages WHERE organization_id = ANY($1::uuid[])", [fixtureOrganizations]);
    await pool.query("DELETE FROM document_processing_jobs WHERE organization_id = ANY($1::uuid[])", [fixtureOrganizations]);
    await pool.query("DELETE FROM application_answers WHERE organization_id = ANY($1::uuid[])", [fixtureOrganizations]);
    await pool.query("DELETE FROM application_documents WHERE organization_id = ANY($1::uuid[])", [fixtureOrganizations]);
    await pool.query("DELETE FROM application_questions WHERE organization_id = ANY($1::uuid[])", [fixtureOrganizations]);
    await pool.query("DELETE FROM applications WHERE organization_id = ANY($1::uuid[])", [fixtureOrganizations]);
    await pool.query("DELETE FROM project_memberships WHERE organization_id = ANY($1::uuid[])", [fixtureOrganizations]);
    await pool.query("DELETE FROM recruitment_projects WHERE organization_id = ANY($1::uuid[])", [fixtureOrganizations]);
    await pool.query("DELETE FROM candidates WHERE organization_id = ANY($1::uuid[])", [fixtureOrganizations]);
    await pool.query("DELETE FROM organization_memberships WHERE organization_id = ANY($1::uuid[])", [fixtureOrganizations]);
    await pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [[ownerA, managerA, ownerB]]);
    await pool.query("DELETE FROM organizations WHERE id = ANY($1::uuid[])", [fixtureOrganizations]);
    await pool.end();
  }
});
