import { and, count, desc, eq, gte, lte, type SQL } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { auditEventInputSchema, auditQuerySchema, type AuditEventInput, type AuditQuery, type AuditQueryInput } from "../../shared/schemas/audit.ts";
import { AuthorizationService } from "../auth/authorization-service.ts";
import type { AuthSession } from "../auth/types.ts";
import * as schema from "../db/schema/index.ts";
import { auditEvents } from "../db/schema/persistence.ts";
import { getDatabase } from "../db/client.ts";

type AuditExecutor = Pick<NodePgDatabase<typeof schema>, "insert">;

export async function insertAuditEvent(executor: AuditExecutor, input: AuditEventInput): Promise<void> {
  const event = auditEventInputSchema.parse(input);
  await executor.insert(auditEvents).values({
    organizationId: event.organizationId,
    actorType: event.actorType,
    actorUserId: event.actorUserId,
    eventType: event.eventType,
    resourceType: event.resourceType,
    resourceId: event.resourceId,
    occurredAt: event.occurredAt,
    metadata: event.metadata,
    requestId: event.requestId,
  });
}

export class AuditEventRepository {
  private readonly database: ReturnType<typeof getDatabase>;

  constructor(database = getDatabase()) { this.database = database; }

  async record(input: AuditEventInput): Promise<void> {
    const event = auditEventInputSchema.parse(input);
    await insertAuditEvent(this.database, event);
  }

  async recordInTransaction(tx: AuditExecutor, input: AuditEventInput): Promise<void> {
    await insertAuditEvent(tx, input);
  }

  async queryForOrganization(organizationId: string, input: AuditQuery) {
    const parsed = auditQuerySchema.parse(input);
    const conditions: SQL[] = [eq(auditEvents.organizationId, organizationId)];
    if (parsed.eventType) conditions.push(eq(auditEvents.eventType, parsed.eventType));
    if (parsed.actorUserId) conditions.push(eq(auditEvents.actorUserId, parsed.actorUserId));
    if (parsed.resourceType) conditions.push(eq(auditEvents.resourceType, parsed.resourceType));
    if (parsed.resourceId) conditions.push(eq(auditEvents.resourceId, parsed.resourceId));
    if (parsed.occurredFrom) conditions.push(gte(auditEvents.occurredAt, parsed.occurredFrom));
    if (parsed.occurredTo) conditions.push(lte(auditEvents.occurredAt, parsed.occurredTo));
    const where = and(...conditions);
    const [total] = await this.database.select({ total: count() }).from(auditEvents).where(where);
    const events = await this.database.select().from(auditEvents).where(where)
      .orderBy(desc(auditEvents.occurredAt), desc(auditEvents.id))
      .limit(parsed.pageSize)
      .offset((parsed.page - 1) * parsed.pageSize);
    return { events, total: total?.total ?? 0, page: parsed.page, pageSize: parsed.pageSize };
  }
}

export class AuditService {
  private readonly repository: AuditEventRepository;
  private readonly authorization: AuthorizationService;

  constructor(
    repository = new AuditEventRepository(),
    authorization = new AuthorizationService({ findMembership: async () => undefined }),
  ) {
    this.repository = repository;
    this.authorization = authorization;
  }

  record(event: AuditEventInput): Promise<void> {
    return this.repository.record(event);
  }

  recordInTransaction(tx: AuditExecutor, event: AuditEventInput): Promise<void> {
    return this.repository.recordInTransaction(tx, event);
  }

  query(session: AuthSession, input: AuditQueryInput) {
    this.authorization.requireRole(session, ["owner", "admin"]);
    const parsed = auditQuerySchema.parse(input);
    return this.repository.queryForOrganization(session.user.tenantId, parsed);
  }
}
