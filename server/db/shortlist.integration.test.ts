import assert from "node:assert/strict";
import { after, test } from "node:test";
import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import type { AuthSession } from "../auth/types.ts";
import { ApplicationService } from "../services/applications.ts";
import { EvaluationService } from "../services/evaluations.ts";
import { ProjectService } from "../services/projects.ts";
import { ShortlistService } from "../services/shortlists.ts";
import { closeDatabasePool, initializeDatabase } from "./client.ts";
import { parseDatabaseConfig } from "./config.ts";
import { organizations } from "./schema/organizations.ts";
import { users } from "./schema/users.ts";
import { organizationMemberships } from "./schema/memberships.ts";
import { candidates } from "./schema/candidates.ts";
import { applications } from "./schema/applications.ts";
import { applicationProfileSnapshots } from "./schema/application-data.ts";
import { evaluationBatchItems, evaluationBatches, evaluationRuns } from "./schema/evaluations.ts";
import { applicationNoteRevisions } from "./schema/recruitment.ts";
import { auditEvents } from "./schema/persistence.ts";
import { applicationShortlists } from "./schema/shortlists.ts";

const databaseUrl = process.env.DATABASE_URL;
after(async () => closeDatabasePool());

test("shortlist access is project/tenant scoped, idempotent, separate from status, and audited with application notes", {
  skip: databaseUrl ? false : "requires local PostgreSQL; set DATABASE_URL and apply db:migrate",
}, async () => {
  const client = initializeDatabase(parseDatabaseConfig());
  const rollback = new Error("rollback shortlist fixture");
  await assert.rejects(client.db.transaction(async (tx) => {
    const db = tx as unknown as ReturnType<typeof import("./client.ts").getDatabase>;
    const tenantId = randomUUID(); const otherTenantId = randomUUID();
    const ownerId = randomUUID(); const outsiderId = randomUUID(); const otherOwnerId = randomUUID();
    const candidateId = randomUUID(); const applicationId = randomUUID();
    const ownerEmail = `shortlist-${ownerId}@example.test`; const outsiderEmail = `shortlist-${outsiderId}@example.test`; const otherEmail = `shortlist-${otherOwnerId}@example.test`;
    await tx.insert(organizations).values([{ id: tenantId, name: "Shortlist tenant", slug: `rm-shortlist-${tenantId}` }, { id: otherTenantId, name: "Other shortlist tenant", slug: `rm-shortlist-${otherTenantId}` }]);
    await tx.insert(users).values([{ id: ownerId, email: ownerEmail, displayName: "Shortlist Owner" }, { id: outsiderId, email: outsiderEmail, displayName: "Non-project Manager" }, { id: otherOwnerId, email: otherEmail, displayName: "Other Tenant Owner" }]);
    await tx.insert(organizationMemberships).values([
      { organizationId: tenantId, userId: ownerId, role: "owner", status: "active" },
      { organizationId: tenantId, userId: outsiderId, role: "manager", status: "active" },
      { organizationId: otherTenantId, userId: otherOwnerId, role: "owner", status: "active" },
    ]);
    const owner: AuthSession = { sessionId: randomUUID(), user: { userId: ownerId, tenantId, email: ownerEmail, displayName: "Shortlist Owner", role: "owner" }, createdAt: Date.now(), expiresAt: Date.now() + 60_000 };
    const outsider: AuthSession = { sessionId: randomUUID(), user: { userId: outsiderId, tenantId, email: outsiderEmail, displayName: "Non-project Manager", role: "manager" }, createdAt: Date.now(), expiresAt: Date.now() + 60_000 };
    const otherOwner: AuthSession = { sessionId: randomUUID(), user: { userId: otherOwnerId, tenantId: otherTenantId, email: otherEmail, displayName: "Other Tenant Owner", role: "owner" }, createdAt: Date.now(), expiresAt: Date.now() + 60_000 };
    const projects = new ProjectService(db);
    const project = await projects.create(owner, { name: "Shortlist role", recruitmentMode: "private" });
    const otherProject = await projects.create(otherOwner, { name: "Other tenant role", recruitmentMode: "private" });
    await tx.insert(candidates).values({ id: candidateId, organizationId: tenantId, fullName: "Shortlist Test Candidate" });
    await tx.insert(applications).values({ id: applicationId, organizationId: tenantId, projectId: project.id, candidateId, source: "private_upload" });
    const profileId = randomUUID();
    const profile = { schemaVersion: 2, personalProfessional: {}, education: [], experience: [], skills: [], projects: [], certifications: [], additional: {}, uncertainty: [], missingInformation: [], inferences: [], processing: { jobId: randomUUID(), pipelineVersion: "shortlist-test", modelId: null, promptVersion: "shortlist-test", createdAt: new Date().toISOString() } };
    await tx.insert(applicationProfileSnapshots).values({ id: profileId, organizationId: tenantId, applicationId, version: 1, profileData: profile, createdByUserId: ownerId });
    const evaluations = new EvaluationService(db);
    const rubric = await evaluations.saveRubric(owner, project.id, { criteria: [{ id: randomUUID(), name: "Role skill", description: "Evidence of the role skill", weight: 100, qualification: "required" }], instructions: "Use saved source evidence only." });
    const batchStart = await evaluations.startBatch(owner, project.id, { applicationIds: [applicationId], idempotencyKey: randomUUID() });
    const [batch] = await tx.select().from(evaluationBatches).where(and(eq(evaluationBatches.organizationId, tenantId), eq(evaluationBatches.id, batchStart.id)));
    const [batchItem] = await tx.select().from(evaluationBatchItems).where(and(eq(evaluationBatchItems.organizationId, tenantId), eq(evaluationBatchItems.batchId, batchStart.id)));
    const evaluationResult = { findings: [], strengths: [], missingQualifications: [], uncertainties: [], overallAssessment: "Fixture evaluation retained by shortlist actions.", calculatedScore: 75, assessedWeight: 100, unassessedWeight: 0, fairnessWarnings: [], scoringVersion: batch!.scoringVersion, evidence: [] };
    const [savedRun] = await tx.insert(evaluationRuns).values({ organizationId: tenantId, projectId: project.id, batchId: batch!.id, batchItemId: batchItem!.id, applicationId, profileSnapshotId: profileId, profileVersion: 1, rubricVersion: rubric.version, previousRunId: null, projectConfigurationSnapshot: batch!.projectConfigurationSnapshot, rubricSnapshot: batch!.rubricSnapshot, result: evaluationResult, modelId: batch!.modelId, promptVersion: batch!.promptVersion, scoringVersion: batch!.scoringVersion }).returning();
    const shortlist = new ShortlistService(db);
    const applicationService = new ApplicationService({} as never, db);

    await assert.rejects(shortlist.add(outsider, applicationId), (error: unknown) => typeof error === "object" && error !== null && "status" in error && error.status === 403);
    await assert.rejects(shortlist.add(otherOwner, applicationId), (error: unknown) => typeof error === "object" && error !== null && "status" in error && error.status === 404);
    await assert.rejects(shortlist.list(owner, otherProject.id), (error: unknown) => typeof error === "object" && error !== null && "status" in error && error.status === 403);

    const firstAdd = await shortlist.add(owner, applicationId);
    assert.deepEqual({ shortlisted: firstAdd.shortlisted, changed: firstAdd.changed }, { shortlisted: true, changed: true });
    const duplicateAdd = await shortlist.add(owner, applicationId);
    assert.deepEqual({ shortlisted: duplicateAdd.shortlisted, changed: duplicateAdd.changed, membershipId: duplicateAdd.membershipId }, { shortlisted: true, changed: false, membershipId: firstAdd.membershipId });
    const listed = await shortlist.list(owner, project.id);
    assert.equal(listed.length, 1);
    assert.equal(listed[0]?.applicationId, applicationId);
    assert.equal(listed[0]?.latestEvaluation?.calculatedScore, 75, "the shortlist shows evaluation context without changing it");

    const note = await applicationService.createNote(owner, applicationId, { body: "Manager-authored shortlist context." });
    await applicationService.updateNote(owner, applicationId, note.id, { body: "Updated manager-authored shortlist context." });
    const revisions = await tx.select().from(applicationNoteRevisions).where(and(eq(applicationNoteRevisions.organizationId, tenantId), eq(applicationNoteRevisions.noteId, note.id)));
    assert.equal(revisions.length, 1);

    const removal = await shortlist.remove(owner, applicationId);
    assert.deepEqual({ shortlisted: removal.shortlisted, changed: removal.changed }, { shortlisted: false, changed: true });
    const duplicateRemoval = await shortlist.remove(owner, applicationId);
    assert.deepEqual({ shortlisted: duplicateRemoval.shortlisted, changed: duplicateRemoval.changed }, { shortlisted: false, changed: false });
    const readded = await shortlist.add(owner, applicationId);
    assert.deepEqual({ shortlisted: readded.shortlisted, changed: readded.changed, membershipId: readded.membershipId }, { shortlisted: true, changed: true, membershipId: firstAdd.membershipId });

    const [application] = await tx.select().from(applications).where(and(eq(applications.organizationId, tenantId), eq(applications.id, applicationId)));
    assert.equal(application?.status, "received", "shortlist actions never mutate application status");
    const [preservedRun] = await tx.select().from(evaluationRuns).where(and(eq(evaluationRuns.organizationId, tenantId), eq(evaluationRuns.id, savedRun!.id)));
    assert.deepEqual(preservedRun?.result, evaluationResult, "shortlist actions preserve saved evaluation results");
    const [membership] = await tx.select().from(applicationShortlists).where(and(eq(applicationShortlists.organizationId, tenantId), eq(applicationShortlists.applicationId, applicationId)));
    assert.equal(membership?.isActive, true);
    const shortlistAudit = await tx.select().from(auditEvents).where(and(eq(auditEvents.organizationId, tenantId), eq(auditEvents.resourceType, "application_shortlist"), eq(auditEvents.resourceId, firstAdd.membershipId!)));
    assert.deepEqual(shortlistAudit.map((event) => event.eventType).sort(), ["application.shortlist_added", "application.shortlist_added", "application.shortlist_removed"].sort());
    const noteAudit = await tx.select().from(auditEvents).where(and(eq(auditEvents.organizationId, tenantId), eq(auditEvents.resourceType, "application"), eq(auditEvents.resourceId, applicationId), inArray(auditEvents.eventType, ["application.note_created", "application.note_updated"])));
    assert.deepEqual(noteAudit.map((event) => event.eventType).sort(), ["application.note_created", "application.note_updated"]);
    assert.ok(noteAudit.every((event) => JSON.stringify(event.metadata).indexOf("shortlist context") < 0), "audit metadata stores note IDs, not private note text");
    throw rollback;
  }), (error: unknown) => error === rollback);
});
