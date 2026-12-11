import { createHash } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import type { AuthSession } from "../auth/types.ts";
import { AuthorizationService } from "../auth/authorization-service.ts";
import { PostgresProjectMembershipRepository } from "../db/repositories/project-memberships.ts";
import { getDatabase } from "../db/client.ts";
import { applications } from "../db/schema/applications.ts";
import { candidates } from "../db/schema/candidates.ts";
import { communications } from "../db/schema/communications.ts";
import { recruitmentProjects } from "../db/schema/projects.ts";
import { insertAuditEvent } from "../audit/service.ts";
import { ApiError } from "../lib/api-error.ts";
import { approveCommunicationSchema, communicationDraftSchema, createCommunicationSchema, type CommunicationDraft } from "../../shared/schemas/communications.ts";
import { EmailDeliveryError, type EmailDeliveryProvider } from "../communications/delivery-provider.ts";

export class CommunicationService {
  private readonly database: ReturnType<typeof getDatabase>;
  private readonly authorization: AuthorizationService;
  private readonly provider: EmailDeliveryProvider;

  constructor(provider: EmailDeliveryProvider, database: ReturnType<typeof getDatabase> = getDatabase()) {
    this.database = database;
    this.authorization = new AuthorizationService(new PostgresProjectMembershipRepository(database));
    this.provider = provider;
  }

  async listProject(session: AuthSession, projectId: string) {
    await this.authorization.requireProjectAccess(session, projectId, "view");
    return this.database.select({ communication: communications, candidateName: candidates.fullName, projectName: recruitmentProjects.name })
      .from(communications)
      .innerJoin(applications, and(eq(applications.organizationId, communications.organizationId), eq(applications.projectId, communications.projectId), eq(applications.id, communications.applicationId)))
      .innerJoin(candidates, and(eq(candidates.organizationId, applications.organizationId), eq(candidates.id, applications.candidateId)))
      .innerJoin(recruitmentProjects, and(eq(recruitmentProjects.organizationId, communications.organizationId), eq(recruitmentProjects.id, communications.projectId)))
      .where(and(eq(communications.organizationId, session.user.tenantId), eq(communications.projectId, projectId), isNull(applications.deletedAt), isNull(recruitmentProjects.deletedAt)))
      .orderBy(desc(communications.updatedAt), desc(communications.createdAt));
  }

  async listApplication(session: AuthSession, applicationId: string) {
    const application = await this.findApplication(session, applicationId);
    await this.authorization.requireProjectAccess(session, application.projectId, "view");
    return this.database.select({ communication: communications }).from(communications)
      .innerJoin(applications, and(eq(applications.organizationId, communications.organizationId), eq(applications.projectId, communications.projectId), eq(applications.id, communications.applicationId)))
      .where(and(eq(communications.organizationId, session.user.tenantId), eq(communications.projectId, application.projectId), eq(communications.applicationId, applicationId), isNull(applications.deletedAt)))
      .orderBy(desc(communications.createdAt)).then(rows => rows.map(row => row.communication));
  }

  async createDraft(session: AuthSession, applicationId: string, rawInput: unknown) {
    const input = createCommunicationSchema.parse({ ...(rawInput as object), applicationId });
    const application = await this.findApplication(session, applicationId);
    await this.authorization.requireProjectAccess(session, application.projectId, "manage");
    const [created] = await this.database.transaction(async tx => {
      const [activeApplication] = await tx.select({ id: applications.id }).from(applications).where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.id, applicationId), isNull(applications.deletedAt))).for("update").limit(1);
      if (!activeApplication) throw new ApiError(404, "application_not_found", "The application was not found.");
      const [row] = await tx.insert(communications).values({ organizationId: session.user.tenantId, projectId: application.projectId, applicationId, createdByUserId: session.user.userId, updatedByUserId: session.user.userId, recipientEmail: input.recipientEmail.toLowerCase(), subject: input.subject, body: input.body }).returning();
      await insertAuditEvent(tx, { eventType: "communication.draft_created", organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, resourceType: "communication", resourceId: row!.id, metadata: { projectId: application.projectId, applicationId } });
      return [row];
    });
    return created;
  }

  async updateDraft(session: AuthSession, communicationId: string, rawInput: unknown) {
    const input = communicationDraftSchema.parse(rawInput);
    const current = await this.findCommunication(session, communicationId);
    await this.authorization.requireProjectAccess(session, current.projectId, "manage");
    return this.database.transaction(async tx => {
      const [activeApplication] = await tx.select({ id: applications.id }).from(applications).where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.id, current.applicationId), isNull(applications.deletedAt))).for("update").limit(1);
      if (!activeApplication) throw new ApiError(404, "application_not_found", "The application was not found.");
      const [locked] = await tx.select().from(communications).where(and(eq(communications.organizationId, session.user.tenantId), eq(communications.id, communicationId))).for("update").limit(1);
      if (!locked) throw new ApiError(404, "communication_not_found", "The communication was not found.");
      if (locked.status !== "draft") throw new ApiError(409, "communication_not_editable", "Only an unapproved draft can be edited.");
      const values = draftValues(input);
      const changedFields = (Object.keys(values) as Array<keyof typeof values>).filter(key => locked[key] !== values[key]);
      if (!changedFields.length) return { ...locked, changed: false };
      const [updated] = await tx.update(communications).set({ ...values, updatedByUserId: session.user.userId, updatedAt: new Date() }).where(and(eq(communications.organizationId, session.user.tenantId), eq(communications.id, communicationId))).returning();
      await insertAuditEvent(tx, { eventType: "communication.draft_updated", organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, resourceType: "communication", resourceId: communicationId, metadata: { projectId: locked.projectId, applicationId: locked.applicationId, changedFields } });
      return { ...updated!, changed: true };
    });
  }

  async preview(session: AuthSession, communicationId: string) {
    const current = await this.findCommunication(session, communicationId);
    await this.authorization.requireProjectAccess(session, current.projectId, "manage");
    if (current.status !== "draft") throw new ApiError(409, "communication_not_previewable", "Only a draft can be previewed for approval.");
    return { communication: current, previewHash: contentHash(current) };
  }

  async approveAndSend(session: AuthSession, communicationId: string, rawInput: unknown) {
    const input = approveCommunicationSchema.parse(rawInput);
    const current = await this.findCommunication(session, communicationId);
    await this.authorization.requireProjectAccess(session, current.projectId, "manage");
    const prepared = await this.database.transaction(async tx => {
      const [activeApplication] = await tx.select({ id: applications.id }).from(applications).where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.id, current.applicationId), isNull(applications.deletedAt))).for("update").limit(1);
      if (!activeApplication) throw new ApiError(404, "application_not_found", "The application was not found.");
      const [locked] = await tx.select().from(communications).where(and(eq(communications.organizationId, session.user.tenantId), eq(communications.id, communicationId))).for("update").limit(1);
      if (!locked) throw new ApiError(404, "communication_not_found", "The communication was not found.");
      if (locked.status !== "draft") {
        if (locked.idempotencyKey === input.idempotencyKey) return { row: locked, shouldSend: false };
        throw new ApiError(409, "communication_already_submitted", "This communication already has an approval or delivery attempt. Create a new draft to contact the candidate again.");
      }
      if (contentHash(locked) !== input.previewHash) throw new ApiError(409, "communication_preview_stale", "The draft changed after preview. Review the current preview before approving it.");
      const now = new Date();
      const [row] = await tx.update(communications).set({ status: "sending", approvedByUserId: session.user.userId, approvedAt: now, approvedContentHash: input.previewHash, idempotencyKey: input.idempotencyKey, deliveryProvider: this.provider.name, updatedAt: now })
        .where(and(eq(communications.organizationId, session.user.tenantId), eq(communications.id, communicationId), eq(communications.status, "draft"))).returning();
      await insertAuditEvent(tx, { eventType: "communication.approved", organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, resourceType: "communication", resourceId: communicationId, metadata: { projectId: locked.projectId, applicationId: locked.applicationId } });
      return { row: row!, shouldSend: true };
    });
    if (!prepared.shouldSend) return { communication: prepared.row, replayed: true };

    try {
      const result = await this.provider.send({ recipientEmail: prepared.row.recipientEmail, subject: prepared.row.subject, body: prepared.row.body, idempotencyKey: input.idempotencyKey });
      const [updated] = await this.database.transaction(async tx => {
        if ((result.kind === "sent" && this.provider.name !== "gmail") || (result.kind === "simulated" && this.provider.name !== "local_test")) throw new EmailDeliveryError("delivery_failed", "The email provider returned an unsupported delivery result.");
        const status = result.kind === "sent" ? "sent" as const : "simulated" as const;
        const [row] = await tx.update(communications).set({ status, deliveryProvider: this.provider.name, sentByUserId: result.kind === "sent" ? session.user.userId : null, senderEmail: result.kind === "sent" ? result.senderEmail.toLowerCase() : null, providerMessageId: result.kind === "sent" ? result.providerMessageId : null, sentAt: result.kind === "sent" ? result.sentAt : null, updatedAt: new Date() })
          .where(and(eq(communications.organizationId, session.user.tenantId), eq(communications.id, communicationId), eq(communications.status, "sending"), eq(communications.idempotencyKey, input.idempotencyKey))).returning();
        if (!row) throw new Error("Communication delivery state could not be finalized.");
        if (status === "sent") await insertAuditEvent(tx, { eventType: "communication.sent", organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, resourceType: "communication", resourceId: communicationId, metadata: { projectId: row.projectId, applicationId: row.applicationId, provider: "gmail" } });
        else await insertAuditEvent(tx, { eventType: "communication.simulated", organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, resourceType: "communication", resourceId: communicationId, metadata: { projectId: row.projectId, applicationId: row.applicationId, provider: "local_test" } });
        return [row];
      });
      return { communication: updated, replayed: false };
    } catch (error) {
      const errorCode = error instanceof EmailDeliveryError && error.code === "email_provider_unavailable" ? "email_provider_unavailable" : "delivery_failed";
      const [failed] = await this.database.transaction(async tx => {
        const [row] = await tx.update(communications).set({ status: "failed", deliveryProvider: this.provider.name, deliveryErrorCode: errorCode, updatedAt: new Date() })
          .where(and(eq(communications.organizationId, session.user.tenantId), eq(communications.id, communicationId), eq(communications.status, "sending"), eq(communications.idempotencyKey, input.idempotencyKey))).returning();
        if (!row) throw error;
        await insertAuditEvent(tx, { eventType: "communication.delivery_failed", organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, resourceType: "communication", resourceId: communicationId, metadata: { projectId: row.projectId, applicationId: row.applicationId, provider: this.provider.name, errorCode } });
        return [row];
      });
      return { communication: failed, replayed: false };
    }
  }

  private async findApplication(session: AuthSession, applicationId: string) {
    const [application] = await this.database.select({ id: applications.id, projectId: applications.projectId, email: candidates.email }).from(applications)
      .innerJoin(candidates, and(eq(candidates.organizationId, applications.organizationId), eq(candidates.id, applications.candidateId)))
      .where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.id, applicationId), isNull(applications.deletedAt))).limit(1);
    if (!application) throw new ApiError(404, "application_not_found", "The application was not found.");
    return application;
  }

  private async findCommunication(session: AuthSession, id: string) {
    const [result] = await this.database.select({ communication: communications }).from(communications)
      .innerJoin(applications, and(eq(applications.organizationId, communications.organizationId), eq(applications.projectId, communications.projectId), eq(applications.id, communications.applicationId)))
      .where(and(eq(communications.organizationId, session.user.tenantId), eq(communications.id, id), isNull(applications.deletedAt))).limit(1);
    const row = result?.communication;
    if (!row) throw new ApiError(404, "communication_not_found", "The communication was not found.");
    return row;
  }
}

function draftValues(input: CommunicationDraft) { return { recipientEmail: input.recipientEmail.toLowerCase(), subject: input.subject, body: input.body }; }
function contentHash(value: Pick<CommunicationDraft, "recipientEmail" | "subject" | "body">): string {
  return createHash("sha256").update(JSON.stringify({ recipientEmail: value.recipientEmail.toLowerCase(), subject: value.subject, body: value.body })).digest("hex");
}
