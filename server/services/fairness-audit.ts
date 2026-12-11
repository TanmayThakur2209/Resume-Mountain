import { and, count, desc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import type { AuthSession } from "../auth/types.ts";
import { AuthorizationService } from "../auth/authorization-service.ts";
import { PostgresProjectMembershipRepository } from "../db/repositories/project-memberships.ts";
import { getDatabase } from "../db/client.ts";
import { applications } from "../db/schema/applications.ts";
import { applicationDocuments, applicationProfileSnapshots } from "../db/schema/application-data.ts";
import { evaluationBatchItems, evaluationBatches, evaluationRuns, evaluationRubricVersions } from "../db/schema/evaluations.ts";
import { auditEvents } from "../db/schema/persistence.ts";
import { recruitmentProjects } from "../db/schema/projects.ts";
import { ApiError } from "../lib/api-error.ts";
import { auditEventTypes } from "../../shared/schemas/audit.ts";
import { z } from "zod";

type FilterInput = { page?: number; pageSize?: number; eventType?: string; actorUserId?: string; from?: string | Date; to?: string | Date; query?: string };
type FairnessDb = ReturnType<typeof getDatabase>;
const object = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const filterSchema = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(50), eventType: z.enum(auditEventTypes).optional(), actorUserId: z.string().uuid().optional(), from: z.coerce.date().optional(), to: z.coerce.date().optional(), query: z.string().trim().max(160).optional() }).strict().superRefine((value, context) => {
  if (value.from && value.to && value.from > value.to) context.addIssue({ code: "custom", path: ["to"], message: "End date must be after start date." });
});
type ParsedFilterInput = z.infer<typeof filterSchema>;
function parseFilters(input: FilterInput) {
  const result = filterSchema.safeParse(input);
  if (!result.success) throw new ApiError(400, "invalid_audit_filter", "The audit filter is invalid.");
  return result.data;
}

export function advisoryFlags(rubric: unknown) {
  const criteria = Array.isArray(object(rubric).criteria) ? object(rubric).criteria as Array<Record<string, unknown>> : [];
  const patterns: Array<[RegExp, string]> = [
    [/\b(age|date of birth|young|old|generation)\b/i, "References age or age-related proxies."],
    [/\b(race|ethnicity|religion|gender|sex|marital status|disability|nationality|pregnan(?:t|cy))\b/i, "References a personal or protected characteristic."],
    [/\b(native speaker|mother tongue|accent)\b/i, "May use language background or accent as a proxy; review only if directly required by the role."],
    [/\b(culture fit|culture-fit|cultural fit|family fit)\b/i, "Uses subjective fit language without a clearly job-related measure."],
    [/\b(elite (?:school|university)|prestigious (?:school|university)|school prestige|graduation year)\b/i, "May rely on institution prestige or graduation timing rather than job-related evidence."],
  ];
  return criteria.flatMap((criterion) => {
    const text = `${String(criterion.name ?? "")} ${String(criterion.description ?? "")}`;
    const matched = patterns.find(([pattern]) => pattern.test(text));
    return matched ? [{ criterionId: String(criterion.id ?? ""), name: String(criterion.name ?? "Criterion"), reason: matched[1], advisory: true as const }] : [];
  });
}

export class FairnessAuditService {
  private readonly db: FairnessDb;
  private readonly authorization: AuthorizationService;
  constructor(db = getDatabase()) { this.db = db; this.authorization = new AuthorizationService(new PostgresProjectMembershipRepository(db)); }

  async summary(session: AuthSession, projectId: string) {
    await this.authorization.requireProjectAccess(session, projectId, "view");
    const tenantId = session.user.tenantId;
    const [project] = await this.db.select({ id: recruitmentProjects.id }).from(recruitmentProjects).where(and(eq(recruitmentProjects.organizationId, tenantId), eq(recruitmentProjects.id, projectId))).limit(1);
    if (!project) throw new ApiError(404, "project_not_found", "The recruitment project was not found.");
    const activeApplicationRows = await this.db.select({ id: applications.id }).from(applications).where(and(eq(applications.organizationId, tenantId), eq(applications.projectId, projectId), isNull(applications.deletedAt)));
    const activeApplicationIds = activeApplicationRows.map(row => row.id);
    const batches = await this.db.select().from(evaluationBatches).where(and(eq(evaluationBatches.organizationId, tenantId), eq(evaluationBatches.projectId, projectId))).orderBy(desc(evaluationBatches.createdAt));
    const runs = activeApplicationIds.length ? await this.db.select().from(evaluationRuns).where(and(eq(evaluationRuns.organizationId, tenantId), eq(evaluationRuns.projectId, projectId), inArray(evaluationRuns.applicationId, activeApplicationIds))).orderBy(desc(evaluationRuns.createdAt)) : [];
    const items = activeApplicationIds.length ? await this.db.select().from(evaluationBatchItems).where(and(eq(evaluationBatchItems.organizationId, tenantId), eq(evaluationBatchItems.projectId, projectId), inArray(evaluationBatchItems.applicationId, activeApplicationIds))) : [];
    const rubricRows = await this.db.select().from(evaluationRubricVersions).where(and(eq(evaluationRubricVersions.organizationId, tenantId), eq(evaluationRubricVersions.projectId, projectId))).orderBy(desc(evaluationRubricVersions.version)).limit(1);
    const docs = await this.db.select({ applicationId: applicationDocuments.applicationId, documentType: applicationDocuments.documentType }).from(applicationDocuments).innerJoin(applications, and(eq(applications.organizationId, applicationDocuments.organizationId), eq(applications.id, applicationDocuments.applicationId))).where(and(eq(applications.organizationId, tenantId), eq(applications.projectId, projectId), isNull(applications.deletedAt)));
    const profiles = await this.db.select({ applicationId: applicationProfileSnapshots.applicationId }).from(applicationProfileSnapshots).innerJoin(applications, and(eq(applications.organizationId, applicationProfileSnapshots.organizationId), eq(applications.id, applicationProfileSnapshots.applicationId))).where(and(eq(applications.organizationId, tenantId), eq(applications.projectId, projectId), isNull(applications.deletedAt)));
    const latestRubric = rubricRows[0];
    const findingTotals = { total: 0, evidenced: 0, missing: 0, uncertain: 0, unsupported: 0 };
    const missingByCriterion = new Map<string, number>();
    const groups = new Map<number, Array<{ runId: string; applicationId: string; criterionId: string; score: number | null; evidenceStatus: string; evidenceIds: string[]; explanation: string }>>();
    const latestByRubricAndApplication = new Set<string>();
    for (const run of runs) {
      const pair = `${run.rubricVersion}:${run.applicationId}`;
      if (latestByRubricAndApplication.has(pair)) continue;
      latestByRubricAndApplication.add(pair);
      const group = groups.get(run.rubricVersion) ?? [];
      const result = object(run.result);
      const findings = Array.isArray(result.findings) ? result.findings as Array<Record<string, unknown>> : [];
      for (const finding of findings) {
        findingTotals.total++;
        const status = String(finding.evidenceStatus ?? "unknown");
        const evidenceIds = Array.isArray(finding.evidenceIds) ? finding.evidenceIds.filter((id): id is string => typeof id === "string") : [];
        if (evidenceIds.length > 0) findingTotals.evidenced++;
        else if (/missing|not_found|insufficient/i.test(status)) { findingTotals.missing++; const key = String(finding.criterionId ?? "unknown"); missingByCriterion.set(key, (missingByCriterion.get(key) ?? 0) + 1); }
        else if (/uncertain|ambiguous/i.test(status)) findingTotals.uncertain++;
        else findingTotals.unsupported++;
        group.push({ runId: run.id, applicationId: run.applicationId, criterionId: String(finding.criterionId ?? "unknown"), score: typeof finding.score === "number" ? finding.score : null, evidenceStatus: status, evidenceIds, explanation: String(finding.explanation ?? "") });
      }
      groups.set(run.rubricVersion, group);
    }
    const consistency = [...groups.entries()].filter(([, records]) => records.length > 1).map(([rubricVersion, records]) => {
      const criterionMap = new Map<string, typeof records>();
      for (const record of records) criterionMap.set(record.criterionId, [...(criterionMap.get(record.criterionId) ?? []), record]);
      return { rubricVersion, criteria: [...criterionMap.entries()].filter(([, values]) => new Set(values.map((item) => item.applicationId)).size > 1).map(([criterionId, values]) => ({ criterionId, applicationCount: new Set(values.map((item) => item.applicationId)).size, scoredCount: values.filter((item) => item.score !== null).length, evidenceLinkedCount: values.filter((item) => item.evidenceIds.length > 0).length, scoreRange: values.some((item) => item.score !== null) ? { min: Math.min(...values.flatMap((item) => item.score === null ? [] : [item.score])), max: Math.max(...values.flatMap((item) => item.score === null ? [] : [item.score])) } : null, examples: values.slice(0, 12).map(({ runId, applicationId, score, evidenceStatus, evidenceIds, explanation }) => ({ runId, applicationId, score, evidenceStatus, evidenceIds, explanation })) })) };
    });
    const recentEvents = await this.auditEventsForProject(tenantId, projectId, { page: 1, pageSize: 8 });
    return {
      evaluationActivity: { batchCount: batches.length, runCount: runs.length, batches: batches.slice(0, 8).map((batch) => ({ id: batch.id, status: batch.status, rubricVersion: batch.rubricVersion, selectedCount: batch.selectedCount, createdAt: batch.createdAt.toISOString(), completedAt: batch.completedAt?.toISOString() ?? null })), itemCounts: { completed: items.filter((item) => item.status === "completed").length, failed: items.filter((item) => item.status === "failed" || item.status === "retryable_failure").length, pending: items.filter((item) => item.status === "queued" || item.status === "processing").length } },
      evidenceCoverage: { ...findingTotals, percentWithEvidenceReferences: findingTotals.total ? Math.round(findingTotals.evidenced / findingTotals.total * 100) : null, basis: "Share of persisted criterion findings linked to at least one evidence reference; descriptive only." },
      missingInformation: { applicationsWithResume: new Set(docs.filter((row) => row.documentType === "resume").map((row) => row.applicationId)).size, applicationsWithProfile: new Set(profiles.map((row) => row.applicationId)).size, missingFindingCount: findingTotals.missing, byCriterion: [...missingByCriterion].map(([criterionId, count]) => ({ criterionId, count })) },
      criteriaReview: { rubricVersion: latestRubric?.version ?? null, criteria: (Array.isArray(object(latestRubric?.rubric).criteria) ? object(latestRubric?.rubric).criteria as Array<Record<string, unknown>> : []).map((criterion) => ({ id: String(criterion.id ?? ""), name: String(criterion.name ?? ""), description: String(criterion.description ?? ""), weight: Number(criterion.weight ?? 0), qualification: String(criterion.qualification ?? "") })), flags: advisoryFlags(latestRubric?.rubric), guidance: "Review criteria for job-relatedness before starting an evaluation batch. Flags are advisory prompts; they do not prove discrimination, rewrite criteria, or change evaluation results." },
      consistency: { basis: "Descriptive comparisons of findings within the same rubric version. Variation is not evidence of bias or discrimination; inspect source evidence and context.", rubricGroups: consistency },
      recentAuditEvents: recentEvents.events,
    };
  }

  async audit(session: AuthSession, projectId: string, input: FilterInput) {
    await this.authorization.requireProjectAccess(session, projectId, "view");
    return this.auditEventsForProject(session.user.tenantId, projectId, parseFilters(input));
  }

  async exportAudit(session: AuthSession, projectId: string, input: FilterInput) {
    await this.authorization.requireProjectAccess(session, projectId, "view");
    const filters = parseFilters(input);
    const first = await this.auditEventsForProject(session.user.tenantId, projectId, { ...filters, page: 1, pageSize: 100 });
    const events = [...first.events];
    for (let page = 2; events.length < first.total; page++) events.push(...(await this.auditEventsForProject(session.user.tenantId, projectId, { ...filters, page, pageSize: 100 })).events);
    const rows = [["occurred_at", "event_type", "actor_type", "actor_user_id", "resource_type", "resource_id", "metadata"]];
    for (const event of events) rows.push([event.occurredAt.toISOString(), event.eventType, event.actorType, event.actorUserId ?? "", event.resourceType, event.resourceId ?? "", JSON.stringify(event.metadata)]);
    const csv = rows.map((row) => row.map((value) => { const safe = /^[=+@\-]/.test(value) ? `'${value}` : value; return `"${safe.replaceAll('"', '""')}"`; }).join(",")).join("\r\n");
    return csv;
  }

  private async auditEventsForProject(tenantId: string, projectId: string, input: ParsedFilterInput) {
    const projectScope = sql`(
      exists (
        select 1 from (
          select 'recruitment_project'::text as resource_type, id from recruitment_projects where organization_id = ${tenantId} and id = ${projectId}
          union all select 'application', id from applications where organization_id = ${tenantId} and project_id = ${projectId}
          union all select 'project_configuration_version', id from project_configuration_versions where organization_id = ${tenantId} and project_id = ${projectId}
          union all select 'project_membership', id from project_memberships where organization_id = ${tenantId} and project_id = ${projectId}
          union all select 'application_shortlist', id from application_shortlists where organization_id = ${tenantId} and project_id = ${projectId}
          union all select 'candidate_duplicate_suggestion', id from candidate_duplicate_suggestions where organization_id = ${tenantId} and project_id = ${projectId}
          union all select 'application_document', id from application_documents where organization_id = ${tenantId} and application_id in (select id from applications where organization_id = ${tenantId} and project_id = ${projectId})
          union all select 'document_processing_job', id from document_processing_jobs where organization_id = ${tenantId} and project_id = ${projectId}
          union all select 'evaluation_rubric_version', id from evaluation_rubric_versions where organization_id = ${tenantId} and project_id = ${projectId}
          union all select 'evaluation_batch', id from evaluation_batches where organization_id = ${tenantId} and project_id = ${projectId}
          union all select 'evaluation_batch_item', id from evaluation_batch_items where organization_id = ${tenantId} and project_id = ${projectId}
          union all select 'evaluation_run', id from evaluation_runs where organization_id = ${tenantId} and project_id = ${projectId}
          union all select 'interview', id from interviews where organization_id = ${tenantId} and project_id = ${projectId}
          union all select 'communication', id from communications where organization_id = ${tenantId} and project_id = ${projectId}
        ) project_resources
        where project_resources.resource_type = ${auditEvents.resourceType} and project_resources.id = ${auditEvents.resourceId}
      )
      or ${auditEvents.metadata}->>'projectId' = ${projectId}
      or ${auditEvents.metadata}->>'applicationId' in (select id::text from applications where organization_id = ${tenantId} and project_id = ${projectId})
    )`;
    const conditions = [eq(auditEvents.organizationId, tenantId), projectScope];
    if (input.eventType) conditions.push(eq(auditEvents.eventType, input.eventType));
    if (input.actorUserId) conditions.push(eq(auditEvents.actorUserId, input.actorUserId));
    if (input.from) conditions.push(gte(auditEvents.occurredAt, new Date(input.from)));
    if (input.to) conditions.push(lte(auditEvents.occurredAt, new Date(input.to)));
    if (input.query) {
      const term = `%${input.query.toLowerCase()}%`;
      conditions.push(sql`lower(concat_ws(' ', ${auditEvents.eventType}, ${auditEvents.actorUserId}, ${auditEvents.resourceType}, ${auditEvents.resourceId})) like ${term}`);
    }
    const where = and(...conditions);
    const [total] = await this.db.select({ total: count() }).from(auditEvents).where(where);
    const page = input.page ?? 1; const pageSize = input.pageSize ?? 50;
    const events = await this.db.select().from(auditEvents).where(where).orderBy(desc(auditEvents.occurredAt), desc(auditEvents.id)).limit(pageSize).offset((page - 1) * pageSize);
    return { events, total: total?.total ?? 0, page, pageSize };
  }
}
