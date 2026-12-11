import assert from "node:assert/strict";
import { after, test } from "node:test";
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { AuthSession } from "../auth/types.ts";
import { InterviewService } from "../services/interviews.ts";
import { ProjectService } from "../services/projects.ts";
import { ShortlistService } from "../services/shortlists.ts";
import { closeDatabasePool, initializeDatabase } from "./client.ts";
import { parseDatabaseConfig } from "./config.ts";
import { organizations } from "./schema/organizations.ts";
import { users } from "./schema/users.ts";
import { organizationMemberships } from "./schema/memberships.ts";
import { candidates } from "./schema/candidates.ts";
import { applications } from "./schema/applications.ts";
import { interviews, interviewFeedbackRevisions } from "./schema/interviews.ts";
import { auditEvents } from "./schema/persistence.ts";

const databaseUrl = process.env.DATABASE_URL; after(async () => closeDatabasePool());
test("interviews enforce tenant/project scope, shortlist gate, audited state changes and append-only feedback without changing application status", { skip: databaseUrl ? false : "requires local PostgreSQL; set DATABASE_URL and apply db:migrate" }, async () => {
  const client = initializeDatabase(parseDatabaseConfig()); const rollback = new Error("rollback interview fixture");
  await assert.rejects(client.db.transaction(async tx => {
    const db = tx as unknown as ReturnType<typeof import("./client.ts").getDatabase>;
    const tenantId = randomUUID(), otherTenantId = randomUUID(), ownerId = randomUUID(), outsiderId = randomUUID(), otherOwnerId = randomUUID(), candidateId = randomUUID(), appId = randomUUID();
    const ownerEmail = `interview-${ownerId}@example.test`, outsiderEmail = `interview-${outsiderId}@example.test`, otherEmail = `interview-${otherOwnerId}@example.test`;
    await tx.insert(organizations).values([{ id: tenantId, name: "Interview tenant", slug: `rm-interview-${tenantId}` }, { id: otherTenantId, name: "Other interview tenant", slug: `rm-interview-${otherTenantId}` }]);
    await tx.insert(users).values([{ id: ownerId, email: ownerEmail, displayName: "Interview Owner" }, { id: outsiderId, email: outsiderEmail, displayName: "Interview Outsider" }, { id: otherOwnerId, email: otherEmail, displayName: "Other Owner" }]);
    await tx.insert(organizationMemberships).values([{ organizationId: tenantId, userId: ownerId, role: "owner", status: "active" }, { organizationId: tenantId, userId: outsiderId, role: "manager", status: "active" }, { organizationId: otherTenantId, userId: otherOwnerId, role: "owner", status: "active" }]);
    const session = (userId: string, orgId: string, email: string, role: AuthSession["user"]["role"]): AuthSession => ({ sessionId: randomUUID(), user: { userId, tenantId: orgId, email, displayName: "Fixture", role }, createdAt: Date.now(), expiresAt: Date.now() + 60_000 });
    const owner = session(ownerId, tenantId, ownerEmail, "owner"), outsider = session(outsiderId, tenantId, outsiderEmail, "manager"), otherOwner = session(otherOwnerId, otherTenantId, otherEmail, "owner");
    const projects = new ProjectService(db), project = await projects.create(owner, { name: "Interview project", recruitmentMode: "private" }), foreignProject = await projects.create(otherOwner, { name: "Foreign interview project", recruitmentMode: "private" });
    await tx.insert(candidates).values({ id: candidateId, organizationId: tenantId, fullName: "Interview Candidate" }); await tx.insert(applications).values({ id: appId, organizationId: tenantId, projectId: project.id, candidateId, source: "private_upload" });
    const shortlists = new ShortlistService(db), service = new InterviewService(db), input = { applicationId: appId, interviewType: "video" as const, scheduledAt: "2027-03-01T10:00:00.000Z", location: null, meetingLink: "https://meet.example.test/room", interviewerName: "Hiring Manager", interviewerEmail: "manager@example.test", instructions: "Use the shared rubric." };
    await assert.rejects(service.schedule(owner, project.id, input), (e: unknown) => typeof e === "object" && e !== null && "status" in e && e.status === 409, "must be shortlisted before scheduling");
    await shortlists.add(owner, appId);
    await assert.rejects(service.schedule(outsider, project.id, input), (e: unknown) => typeof e === "object" && e !== null && "status" in e && e.status === 403);
    await assert.rejects(service.schedule(otherOwner, project.id, input), (e: unknown) => typeof e === "object" && e !== null && "status" in e && e.status === 403);
    await assert.rejects(service.listProject(owner, foreignProject.id), (e: unknown) => typeof e === "object" && e !== null && "status" in e && e.status === 403);
    const saved = await service.schedule(owner, project.id, input); const interviewId = saved.id;
    assert.equal((await service.listProject(owner, project.id)).length, 1); assert.equal((await service.listApplication(owner, appId)).length, 1);
    const scheduleInput = { interviewType: input.interviewType, scheduledAt: input.scheduledAt, location: input.location, meetingLink: input.meetingLink, interviewerName: input.interviewerName, interviewerEmail: input.interviewerEmail, instructions: input.instructions };
    await assert.rejects(service.updateSchedule(otherOwner, interviewId, scheduleInput), (e: unknown) => typeof e === "object" && e !== null && "status" in e && e.status === 404);
    const edited = await service.updateSchedule(owner, interviewId, { ...scheduleInput, scheduledAt: "2027-03-02T10:00:00.000Z" }); assert.equal(edited.scheduledAt.toISOString(), "2027-03-02T10:00:00.000Z");
    await service.complete(owner, interviewId);
    const feedback = { ratings: [{ criterion: "Role skill demonstration", rating: 4, notes: "Provided a concrete example." }], overallNotes: "Consistent with interview evidence." };
    const first = await service.saveFeedback(owner, interviewId, feedback), second = await service.saveFeedback(owner, interviewId, feedback);
    assert.deepEqual([first.version, second.version], [1, 2]);
    const expectImmutable = async (operation: (savepoint: typeof tx) => Promise<unknown>) => assert.rejects(tx.transaction(async savepoint => { await assert.rejects(operation(savepoint)); throw new Error("rollback failed mutation savepoint"); }), /rollback failed mutation savepoint/);
    await expectImmutable(savepoint => savepoint.update(interviewFeedbackRevisions).set({ feedback }).where(eq(interviewFeedbackRevisions.id, first.id)));
    await expectImmutable(savepoint => savepoint.delete(interviewFeedbackRevisions).where(eq(interviewFeedbackRevisions.id, first.id)));
    await assert.rejects(service.updateSchedule(owner, interviewId, scheduleInput), (e: unknown) => typeof e === "object" && e !== null && "status" in e && e.status === 409);
    const cancellationTarget = await service.schedule(owner, project.id, input);
    assert.equal((await service.cancel(owner, cancellationTarget.id)).status, "cancelled");
    assert.equal((await service.cancel(owner, cancellationTarget.id)).changed, false, "repeated cancellation is idempotent");
    const current = await tx.select().from(interviews).where(and(eq(interviews.organizationId, tenantId), eq(interviews.id, interviewId)));
    assert.equal(current[0]?.status, "completed");
    const app = await tx.select().from(applications).where(and(eq(applications.organizationId, tenantId), eq(applications.id, appId))); assert.equal(app[0]?.status, "received", "interview lifecycle does not change application status");
    const revisions = await tx.select().from(interviewFeedbackRevisions).where(eq(interviewFeedbackRevisions.interviewId, interviewId)); assert.equal(revisions.length, 2);
    const audit = await tx.select().from(auditEvents).where(and(eq(auditEvents.organizationId, tenantId), eq(auditEvents.resourceType, "interview"), eq(auditEvents.resourceId, interviewId)));
    assert.deepEqual(audit.map(x => x.eventType).sort(), ["interview.completed", "interview.feedback_recorded", "interview.feedback_recorded", "interview.scheduled", "interview.updated"].sort());
    assert.ok(audit.every(x => !JSON.stringify(x.metadata).includes("Consistent with interview evidence")), "feedback content is not copied into audit metadata");
    const cancelledAudit = await tx.select().from(auditEvents).where(and(eq(auditEvents.organizationId, tenantId), eq(auditEvents.resourceType, "interview"), eq(auditEvents.resourceId, cancellationTarget.id)));
    assert.deepEqual(cancelledAudit.map(x => x.eventType), ["interview.scheduled", "interview.cancelled"], "repeat cancellation does not create duplicate audit events");
    throw rollback;
  }), error => error === rollback);
});



