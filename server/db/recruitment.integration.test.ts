import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { eq } from "drizzle-orm";
import { ApiError } from "../lib/api-error.ts";
import { ApplicationService } from "../services/applications.ts";
import { ProjectService } from "../services/projects.ts";
import { LocalFileStorage } from "../storage/local-storage.ts";
import { initializeDatabase, closeDatabasePool, type DatabaseClient } from "./client.ts";
import { parseDatabaseConfig } from "./config.ts";
import { organizations } from "./schema/organizations.ts";
import { users } from "./schema/users.ts";
import { organizationMemberships } from "./schema/memberships.ts";
import { applications as applicationRows } from "./schema/applications.ts";
import { candidates } from "./schema/candidates.ts";
import { candidateDuplicateSuggestions } from "./schema/recruitment.ts";
import { documentProcessingJobs } from "./schema/application-data.ts";
import type { AuthSession } from "../../server/auth/types.ts";
import type { FileStorageProvider } from "../storage/types.ts";

const databaseUrl = process.env.DATABASE_URL;

test("public and private intake preserve application scope, human identity review, and tenant isolation", {
  skip: databaseUrl ? false : "requires local PostgreSQL; set DATABASE_URL and apply db:migrate",
}, async () => {
  const client = initializeDatabase(parseDatabaseConfig());
  const storageRoot = await mkdtemp(join(tmpdir(), "rm-phase3-integration-"));
  const storage = new LocalFileStorage({ root: storageRoot, maxDocumentSizeBytes: 2 * 1024 * 1024 });
  const rollback = new Error("rollback phase 3 fixture");
  const pdf = Buffer.from("%PDF-1.4\nResume Mountain integration fixture\n%%EOF").toString("base64");
  try {
    await assert.rejects(client.db.transaction(async transaction => {
      const db = transaction as unknown as ReturnType<typeof import("./client.ts").getDatabase>;
      const tenantId = randomUUID(); const userId = randomUUID(); const otherTenantId = randomUUID(); const otherUserId = randomUUID();
      const email = `phase3-${userId}@example.test`;
      await transaction.insert(organizations).values([{ id: tenantId, name: "Phase 3 Fixture", slug: `rm-phase3-${tenantId}` }, { id: otherTenantId, name: "Other Tenant", slug: `rm-phase3-${otherTenantId}` }]);
      await transaction.insert(users).values([{ id: userId, email, displayName: "Phase 3 Manager" }, { id: otherUserId, email: `other-${otherUserId}@example.test`, displayName: "Other Tenant User" }]);
      await transaction.insert(organizationMemberships).values([{ organizationId: tenantId, userId, role: "owner", status: "active" }, { organizationId: otherTenantId, userId: otherUserId, role: "owner", status: "active" }]);
      const session: AuthSession = { sessionId: randomUUID(), user: { userId, tenantId, email, displayName: "Phase 3 Manager", role: "owner" }, createdAt: Date.now(), expiresAt: Date.now() + 60_000 };
      const projects = new ProjectService(db); const applications = new ApplicationService(storage, db);

      const publicProject = await projects.create(session, { name: "Public engineering", recruitmentMode: "public" });
      const publicId = publicProject.publicId!;
      await projects.update(session, publicProject.id, { configuration: { ...publicProject.configuration, jobTitle: "Engineer", jobDescription: "Build reliable systems." } });
      await projects.addQuestion(session, publicProject.id, { questionText: "Why this role?", questionType: "short_text", required: true, displayOrder: 0, options: null });
      await projects.setStatus(session, publicProject.id, { status: "active" });
      const publicJob = await projects.publicJob(publicId);
      await assert.rejects(applications.submitPublic(publicId, { name: "Alex Candidate", email, configurationVersion: publicJob.configurationVersion, idempotencyKey: randomUUID(), answers: [], resume: { filename: "resume.pdf", mimeType: "application/pdf", base64: pdf } }), (error: unknown) => error instanceof ApiError && error.status === 400, "required application answers are checked server-side");
      const firstIdempotencyKey = randomUUID();
      const firstInput = { name: "Alex Candidate", email, phone: "+1 555 0100", configurationVersion: publicJob.configurationVersion, idempotencyKey: firstIdempotencyKey, answers: [{ questionId: publicJob.questions[0]!.id, value: "I build dependable services." }], resume: { filename: "resume.pdf", mimeType: "application/pdf", base64: pdf } };
      const firstSubmission = await applications.submitPublic(publicId, firstInput);
      const firstRetry = await applications.submitPublic(publicId, firstInput);
      assert.equal(firstRetry.alreadySubmitted, true, "the same submission can safely retry after a lost response");
      const raceInput = { name: "Race Candidate", email: "race-candidate@example.test", phone: null, configurationVersion: publicJob.configurationVersion, idempotencyKey: randomUUID(), answers: [{ questionId: publicJob.questions[0]!.id, value: "Reliable systems work." }], resume: { filename: "race.pdf", mimeType: "application/pdf", base64: pdf } };
      const raceBytes = Buffer.from(pdf, "base64");
      const raceChecksum = createHash("sha256").update(JSON.stringify({ name: raceInput.name, email: raceInput.email, phone: null, answers: raceInput.answers, configurationVersion: raceInput.configurationVersion, resumeChecksum: createHash("sha256").update(raceBytes).digest("hex") })).digest("hex");
      let raceStorageKey = ""; let raceCleanupCount = 0;
      const raceStorage: FileStorageProvider = {
        async put(file) {
          const raceCandidateId = randomUUID();
          await db.insert(candidates).values({ id: raceCandidateId, organizationId: tenantId, fullName: raceInput.name, email: raceInput.email, normalizedEmail: raceInput.email });
          await db.insert(applicationRows).values({ organizationId: tenantId, projectId: publicProject.id, candidateId: raceCandidateId, source: "public_application", configurationVersion: raceInput.configurationVersion, idempotencyKey: raceInput.idempotencyKey, requestChecksum: raceChecksum });
          const stored = await storage.put(file); raceStorageKey = stored.storageKey; return stored;
        },
        get: (key, checksum) => storage.get(key, checksum),
        async delete(key) { raceCleanupCount++; return storage.delete(key); },
        exists: (key) => storage.exists(key),
        getMetadata: (key) => storage.getMetadata(key),
      };
      const racedSubmission = await new ApplicationService(raceStorage, db).submitPublic(publicId, raceInput);
      assert.equal(racedSubmission.alreadySubmitted, true, "a matching idempotency row committed after the preflight read is recognized inside the serialized transaction");
      assert.equal(raceCleanupCount, 1);
      assert.equal(await storage.exists(raceStorageKey), false, "the duplicate resume object created before the transaction is compensated");
      await assert.rejects(applications.submitPublic(publicId, { ...firstInput, idempotencyKey: randomUUID() }), (error: unknown) => error instanceof ApiError && error.status === 409, "a second application from the same email to this project is not silently created");
      const [firstApplication] = await db.select().from(applicationRows).where(eq(applicationRows.publicReference, firstSubmission.confirmationReference));
      const firstDetail = await applications.details(session, firstApplication!.id);
      assert.equal(firstDetail.answers[0]?.questionText, "Why this role?");
      assert.equal(firstDetail.documents.length, 1);
      const publicJobs = await db.select().from(documentProcessingJobs).where(eq(documentProcessingJobs.applicationId, firstApplication!.id));
      assert.equal(publicJobs.length, 1, "a valid public application queues exactly one resume job, including on idempotent request retry");
      assert.equal(publicJobs[0]?.status, "queued");

      const otherPublicProject = await projects.create(session, { name: "Public systems", recruitmentMode: "public" });
      await projects.update(session, otherPublicProject.id, { configuration: { ...otherPublicProject.configuration, jobTitle: "Systems Engineer", jobDescription: "Maintain systems." } });
      await projects.setStatus(session, otherPublicProject.id, { status: "active" });
      const secondJob = await projects.publicJob(otherPublicProject.publicId!);
      const secondSubmission = await applications.submitPublic(otherPublicProject.publicId!, { name: "Alex Candidate", email, configurationVersion: secondJob.configurationVersion, idempotencyKey: randomUUID(), answers: [], resume: { filename: "second-resume.pdf", mimeType: "application/pdf", base64: pdf } });
      const [secondApplication] = await db.select().from(applicationRows).where(eq(applicationRows.publicReference, secondSubmission.confirmationReference));
      const [duplicate] = await db.select().from(candidateDuplicateSuggestions).where(eq(candidateDuplicateSuggestions.applicationId, secondApplication!.id));
      assert.ok(duplicate, "an exact-email match produces a manager-review suggestion");
      await applications.reviewDuplicate(session, duplicate!.id, { decision: "confirmed" });
      const mergedIdentityApplication = await applications.details(session, secondApplication!.id);
      assert.equal(mergedIdentityApplication.candidateId, firstApplication.candidateId, "manager confirmation reuses the identity while preserving separate application data");

      const privateProject = await projects.create(session, { name: "Private referral intake", recruitmentMode: "private" });
      const importSession = await applications.createImportSession(session, privateProject.id);
      const privateUploadKey = randomUUID();
      const staged = await applications.uploadImportFile(session, privateProject.id, importSession!.id, { uploadKey: privateUploadKey, filename: "referral.pdf", mimeType: "application/pdf", base64: pdf });
      const privateUploadRetry = await applications.uploadImportFile(session, privateProject.id, importSession!.id, { uploadKey: privateUploadKey, filename: "referral.pdf", mimeType: "application/pdf", base64: pdf });
      assert.equal(privateUploadRetry.id, staged!.id, "a retry with the same key and bytes reuses the staged record");
      await assert.rejects(applications.uploadImportFile(session, privateProject.id, importSession!.id, { uploadKey: privateUploadKey, filename: "referral.pdf", mimeType: "application/pdf", base64: Buffer.from("%PDF-1.4\nDifferent contents\n%%EOF").toString("base64") }), (error: unknown) => error instanceof ApiError && error.status === 409, "an upload key cannot silently alias changed file bytes");
      assert.equal((await db.select().from(documentProcessingJobs).where(eq(documentProcessingJobs.organizationId, tenantId))).length, 2, "unconfirmed private files are not processed");
      await applications.updateImportRecord(session, privateProject.id, importSession!.id, staged!.id, { candidateName: "Alex Candidate", candidateEmail: email, existingCandidateId: firstApplication.candidateId, sourceInformation: "Referral", managerNotes: "Manager-only context." });
      const review = await applications.getImportSession(session, privateProject.id, importSession!.id);
      const confirmed = await applications.confirmImport(session, privateProject.id, importSession!.id, { recordIds: [staged!.id] });
      assert.equal(confirmed.importedCount, 1);
      const privateApplicationId = confirmed.applications[0]!.applicationId;
      const privateDetail = await applications.details(session, privateApplicationId);
      assert.equal(privateDetail.candidateId, firstApplication.candidateId);
      assert.equal(privateDetail.notes[0]?.body, "Manager-only context.");
      assert.equal(privateDetail.documents.length, 1);
      const privateJobs = await db.select().from(documentProcessingJobs).where(eq(documentProcessingJobs.applicationId, privateApplicationId));
      assert.equal(privateJobs.length, 1, "manager confirmation queues the private resume through the same pipeline");
      assert.equal(review.records.length, 1);

      const sharedCandidateApplications = await db.select().from(applicationRows).where(eq(applicationRows.candidateId, firstApplication!.candidateId));
      assert.equal(sharedCandidateApplications.length, 3, "one candidate identity can have independent applications from public and private intake");
      await assert.rejects(applications.details({ ...session, user: { ...session.user, tenantId: otherTenantId, userId: otherUserId, email: `other-${otherUserId}@example.test` } }, firstApplication!.id), (error: unknown) => error instanceof ApiError && error.status === 404);
      await applications.changeStatus(session, firstApplication!.id, { status: "in_review" });
      await assert.rejects(applications.changeStatus(session, firstApplication!.id, { status: "received" }), (error: unknown) => error instanceof ApiError && error.status === 409);
      const note = await applications.createNote(session, firstApplication!.id, { body: "Evidence remains application scoped." });
      await applications.updateNote(session, firstApplication!.id, note!.id, { body: "Revised manager note." });
      const refreshed = await applications.details(session, firstApplication!.id);
      assert.equal(refreshed.notes[0]?.body, "Revised manager note.");
      assert.equal(refreshed.statusHistory.length, 2);
      assert.equal(refreshed.documents.length, 1, "each application retains its own resume document");
      throw rollback;
    }), error => error === rollback);
  } finally {
    await rm(storageRoot, { recursive: true, force: true });
    await closeDatabasePool();
  }
});
