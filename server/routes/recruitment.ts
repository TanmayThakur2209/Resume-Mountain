import { pipeline } from "node:stream/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import type { AuthService } from "../auth/auth-service.ts";
import { requireAuthenticatedUser } from "../auth/middleware.ts";
import { AUTH_COOKIE_NAME } from "../auth/cookie.ts";
import { ApiError } from "../lib/api-error.ts";
import { requireSameOriginRequest } from "../middleware/csrf.ts";
import { enforcePublicSubmissionRateLimit } from "../middleware/public-rate-limit.ts";
import type { ProjectService } from "../services/projects.ts";
import type { ApplicationService } from "../services/applications.ts";
import type { DocumentProcessingService } from "../services/document-processing.ts";
import type { EvaluationService } from "../services/evaluations.ts";
import type { ShortlistService } from "../services/shortlists.ts";
import type { InterviewService } from "../services/interviews.ts";
import type { CommunicationService } from "../services/communications.ts";
import type { FairnessAuditService } from "../services/fairness-audit.ts";
import { processingRetrySchema } from "../../shared/schemas/document-processing.ts";
import { saveEvaluationRubricSchema, startEvaluationBatchSchema } from "../../shared/schemas/evaluation.ts";

export interface RecruitmentRouteOptions {
  authService: AuthService;
  projectService: ProjectService;
  applicationService: ApplicationService;
  documentProcessingService?: DocumentProcessingService;
  evaluationService?: EvaluationService;
  shortlistService?: ShortlistService;
  interviewService?: InterviewService;
  communicationService?: CommunicationService;
  fairnessAuditService?: FairnessAuditService;
  expectedOrigin: string;
}

const idSchema = z.string().uuid();
function parseId(value: string | undefined): string {
  const parsed = idSchema.safeParse(value);
  if (!parsed.success) throw new ApiError(400, "invalid_identifier", "A valid resource identifier is required.");
  return parsed.data;
}

async function readJsonBody(request: IncomingMessage, maxBytes = 32 * 1024 * 1024): Promise<unknown> {
  if (!request.headers["content-type"]?.toLowerCase().startsWith("application/json")) throw new ApiError(415, "unsupported_media_type", "Send request data as JSON.");
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.length;
    if (total > maxBytes) throw new ApiError(413, "request_too_large", "The uploaded request exceeds the allowed size.");
    chunks.push(buffer);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown; }
  catch { throw new ApiError(400, "invalid_json", "The request body must contain valid JSON."); }
}

function queryObject(url: URL): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of url.searchParams) result[key] = value;
  return result;
}

function sendJson(response: ServerResponse, status: number, data: unknown): void {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  response.end(JSON.stringify({ ok: true, data }));
}

function statusFor(method: string): number { return method === "POST" ? 201 : 200; }

export async function handleRecruitmentRoute(request: IncomingMessage, response: ServerResponse, options: RecruitmentRouteOptions): Promise<boolean> {
  const url = new URL(request.url ?? "/", "http://localhost");
  const path = url.pathname;
  if (!path.startsWith("/api/projects") && !path.startsWith("/api/applications") && !path.startsWith("/api/interviews") && !path.startsWith("/api/communications") && !path.startsWith("/api/evaluation-batches") && !path.startsWith("/api/public/jobs") && !path.startsWith("/api/candidate-duplicate-suggestions") && path !== "/api/recruitment/summary" && path !== "/api/shortlist") return false;
  if (path.startsWith("/api/public/jobs/")) {
    const pieces = path.split("/").filter(Boolean);
    const publicId = parseId(pieces[3]);
    if (pieces.length === 4 && request.method === "GET") {
      sendJson(response, 200, await options.projectService.publicJob(publicId));
      return true;
    }
    if (pieces.length === 5 && pieces[4] === "applications" && request.method === "POST") {
      requireSameOriginRequest(request, options.expectedOrigin);
      enforcePublicSubmissionRateLimit(request, publicId);
      sendJson(response, 201, await options.applicationService.submitPublic(publicId, await readJsonBody(request)));
      return true;
    }
    throw new ApiError(404, "route_not_found", "The recruitment route was not found.");
  }

  const session = await requireAuthenticatedUser(request, options.authService, AUTH_COOKIE_NAME);
  if (request.method === "POST" || request.method === "PATCH" || request.method === "PUT" || request.method === "DELETE") requireSameOriginRequest(request, options.expectedOrigin);
  const segments = path.split("/").filter(Boolean);

  if (options.evaluationService && segments[0] === "api" && segments[1] === "evaluation-batches" && segments[2]) {
    const batchId = parseId(segments[2]);
    if (segments.length === 3 && request.method === "GET") { sendJson(response, 200, await options.evaluationService.batch(session, batchId)); return true; }
    if (segments.length === 4 && segments[3] === "retry" && request.method === "POST") { sendJson(response, 200, await options.evaluationService.retryBatch(session, batchId)); return true; }
  }

  if (path === "/api/recruitment/summary" && request.method === "GET") { sendJson(response, 200, await options.projectService.dashboardSummary(session)); return true; }

  if (options.shortlistService && path === "/api/shortlist" && request.method === "GET") {
    const projectId = parseId(url.searchParams.get("projectId") ?? undefined);
    sendJson(response, 200, await options.shortlistService.list(session, projectId));
    return true;
  }

  if (options.interviewService && segments[0] === "api" && segments[1] === "interviews" && segments[2]) {
    const interviewId = parseId(segments[2]);
    if (segments.length === 4 && segments[3] === "feedback-history" && request.method === "GET") { sendJson(response, 200, await options.interviewService.feedbackHistory(session, interviewId)); return true; }
    if (segments.length === 3 && request.method === "PUT") { sendJson(response, 200, await options.interviewService.updateSchedule(session, interviewId, await readJsonBody(request, 32 * 1024))); return true; }
    if (segments.length === 4 && segments[3] === "complete" && request.method === "POST") { sendJson(response, 200, await options.interviewService.complete(session, interviewId)); return true; }
    if (segments.length === 4 && segments[3] === "cancel" && request.method === "POST") { sendJson(response, 200, await options.interviewService.cancel(session, interviewId)); return true; }
    if (segments.length === 4 && segments[3] === "feedback" && request.method === "PUT") { sendJson(response, 201, await options.interviewService.saveFeedback(session, interviewId, await readJsonBody(request, 64 * 1024))); return true; }
  }

  if (options.communicationService && path === "/api/communications" && request.method === "GET") {
    const projectId = parseId(url.searchParams.get("projectId") ?? undefined);
    sendJson(response, 200, await options.communicationService.listProject(session, projectId));
    return true;
  }
  if (options.communicationService && segments[0] === "api" && segments[1] === "communications" && segments[2]) {
    const communicationId = parseId(segments[2]);
    if (segments.length === 4 && segments[3] === "preview" && request.method === "GET") { sendJson(response, 200, await options.communicationService.preview(session, communicationId)); return true; }
    if (segments.length === 3 && request.method === "PUT") { sendJson(response, 200, await options.communicationService.updateDraft(session, communicationId, await readJsonBody(request, 64 * 1024))); return true; }
    if (segments.length === 4 && segments[3] === "approve-send" && request.method === "POST") { sendJson(response, 200, await options.communicationService.approveAndSend(session, communicationId, await readJsonBody(request, 16 * 1024))); return true; }
  }

  if (path === "/api/projects" && request.method === "GET") {
    sendJson(response, 200, await options.projectService.list(session, queryObject(url)));
    return true;
  }
  if (path === "/api/projects" && request.method === "POST") {
    sendJson(response, 201, await options.projectService.create(session, await readJsonBody(request, 256 * 1024)));
    return true;
  }
  if (segments[0] === "api" && segments[1] === "projects" && segments[2]) {
    const projectId = parseId(segments[2]);
    if (segments.length === 3 && request.method === "DELETE") { sendJson(response, 200, await options.projectService.delete(session, projectId)); return true; }
    if (options.fairnessAuditService && segments.length === 4 && segments[3] === "fairness" && request.method === "GET") { sendJson(response, 200, await options.fairnessAuditService.summary(session, projectId)); return true; }
    if (options.fairnessAuditService && segments.length === 5 && segments[3] === "audit" && segments[4] === "export" && request.method === "GET") {
      const query = { page: url.searchParams.has("page") ? Number(url.searchParams.get("page")) : 1, pageSize: url.searchParams.has("pageSize") ? Number(url.searchParams.get("pageSize")) : 50, eventType: url.searchParams.get("eventType") ?? undefined, actorUserId: url.searchParams.get("actorUserId") ?? undefined, from: url.searchParams.get("from") ?? undefined, to: url.searchParams.get("to") ?? undefined, query: url.searchParams.get("query") ?? undefined };
      const csv = await options.fairnessAuditService.exportAudit(session, projectId, query);
      response.writeHead(200, { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="resume-mountain-audit-${projectId}.csv"`, "cache-control": "no-store" }); response.end(csv); return true;
    }
    if (options.fairnessAuditService && segments.length === 4 && segments[3] === "audit" && request.method === "GET") {
      const query = { page: url.searchParams.has("page") ? Number(url.searchParams.get("page")) : 1, pageSize: url.searchParams.has("pageSize") ? Number(url.searchParams.get("pageSize")) : 50, eventType: url.searchParams.get("eventType") ?? undefined, actorUserId: url.searchParams.get("actorUserId") ?? undefined, from: url.searchParams.get("from") ?? undefined, to: url.searchParams.get("to") ?? undefined, query: url.searchParams.get("query") ?? undefined };
      sendJson(response, 200, await options.fairnessAuditService.audit(session, projectId, query)); return true;
    }
    if (options.evaluationService && segments.length === 4 && segments[3] === "evaluation-rubric" && request.method === "GET") { sendJson(response, 200, await options.evaluationService.rubric(session, projectId)); return true; }
    if (options.evaluationService && segments.length === 4 && segments[3] === "evaluation-rubric" && request.method === "PUT") { sendJson(response, 200, await options.evaluationService.saveRubric(session, projectId, saveEvaluationRubricSchema.parse(await readJsonBody(request, 256 * 1024)))); return true; }
    if (options.evaluationService && segments.length === 4 && segments[3] === "evaluation-candidates" && request.method === "GET") { sendJson(response, 200, await options.evaluationService.candidates(session, projectId)); return true; }
    if (options.evaluationService && segments.length === 4 && segments[3] === "evaluation-batches" && request.method === "GET") { sendJson(response, 200, await options.evaluationService.listBatches(session, projectId)); return true; }
    if (options.evaluationService && segments.length === 4 && segments[3] === "evaluation-batches" && request.method === "POST") { sendJson(response, 201, await options.evaluationService.startBatch(session, projectId, startEvaluationBatchSchema.parse(await readJsonBody(request, 256 * 1024)))); return true; }
    if (options.interviewService && segments.length === 4 && segments[3] === "interviews" && request.method === "GET") { sendJson(response, 200, await options.interviewService.listProject(session, projectId)); return true; }
    if (options.interviewService && segments.length === 4 && segments[3] === "interviews" && request.method === "POST") { sendJson(response, 201, await options.interviewService.schedule(session, projectId, await readJsonBody(request, 32 * 1024))); return true; }
    if (segments.length === 3 && request.method === "GET") { sendJson(response, 200, await options.projectService.get(session, projectId)); return true; }
    if (segments.length === 3 && request.method === "PATCH") { sendJson(response, 200, await options.projectService.update(session, projectId, await readJsonBody(request, 256 * 1024))); return true; }
    if (segments.length === 4 && segments[3] === "status" && request.method === "POST") { sendJson(response, 200, await options.projectService.setStatus(session, projectId, await readJsonBody(request, 16 * 1024))); return true; }
    if (segments.length === 4 && segments[3] === "questions" && request.method === "GET") { sendJson(response, 200, await options.projectService.getQuestions(session, projectId)); return true; }
    if (segments.length === 4 && segments[3] === "questions" && request.method === "POST") { sendJson(response, 201, await options.projectService.addQuestion(session, projectId, await readJsonBody(request, 64 * 1024))); return true; }
    if (segments.length === 5 && segments[3] === "questions" && segments[4] === "reorder" && request.method === "POST") { sendJson(response, 200, await options.projectService.reorderQuestions(session, projectId, await readJsonBody(request, 32 * 1024))); return true; }
    if (segments.length === 5 && segments[3] === "questions" && request.method === "PATCH") { sendJson(response, 200, await options.projectService.updateQuestion(session, projectId, parseId(segments[4]), await readJsonBody(request, 64 * 1024))); return true; }
    if (segments.length === 5 && segments[3] === "questions" && request.method === "DELETE") { sendJson(response, 200, await options.projectService.archiveQuestion(session, projectId, parseId(segments[4]))); return true; }
    if (segments.length === 4 && segments[3] === "members" && request.method === "POST") { sendJson(response, 201, await options.projectService.addMember(session, projectId, await readJsonBody(request, 16 * 1024) as { userId: string; role: "project_manager" | "reviewer" | "viewer" })); return true; }
    if (segments.length === 5 && segments[3] === "members" && request.method === "PATCH") { sendJson(response, 200, await options.projectService.updateMember(session, projectId, parseId(segments[4]), await readJsonBody(request, 16 * 1024))); return true; }
    if (segments.length === 5 && segments[3] === "members" && request.method === "DELETE") { sendJson(response, 200, await options.projectService.removeMember(session, projectId, parseId(segments[4]))); return true; }
    if (segments.length === 4 && segments[3] === "import-sessions" && request.method === "POST") { sendJson(response, 201, await options.applicationService.createImportSession(session, projectId)); return true; }
    if (segments.length >= 5 && segments[3] === "import-sessions") {
      const importSessionId = parseId(segments[4]);
      if (segments.length === 5 && request.method === "GET") { sendJson(response, 200, await options.applicationService.getImportSession(session, projectId, importSessionId)); return true; }
      if (segments.length === 6 && segments[5] === "files" && request.method === "POST") { sendJson(response, 201, await options.applicationService.uploadImportFile(session, projectId, importSessionId, await readJsonBody(request))); return true; }
      if (segments.length === 6 && segments[5] === "confirm" && request.method === "POST") { sendJson(response, 200, await options.applicationService.confirmImport(session, projectId, importSessionId, await readJsonBody(request, 32 * 1024))); return true; }
      if (segments.length === 6 && segments[5] === "cancel" && request.method === "POST") { sendJson(response, 200, await options.applicationService.cancelImportSession(session, projectId, importSessionId)); return true; }
      if (segments.length === 7 && segments[5] === "records" && request.method === "PATCH") { sendJson(response, 200, await options.applicationService.updateImportRecord(session, projectId, importSessionId, parseId(segments[6]), await readJsonBody(request, 32 * 1024))); return true; }
      if (segments.length === 7 && segments[5] === "records" && request.method === "DELETE") { sendJson(response, 200, await options.applicationService.discardImportRecord(session, projectId, importSessionId, parseId(segments[6]))); return true; }
    }
  }
  if (path === "/api/applications" && request.method === "GET") {
    sendJson(response, 200, await options.applicationService.list(session, queryObject(url)));
    return true;
  }
  if (segments[0] === "api" && segments[1] === "applications" && segments[2]) {
    const applicationId = parseId(segments[2]);
    if (segments.length === 3 && request.method === "DELETE") { sendJson(response, 200, await options.applicationService.delete(session, applicationId)); return true; }
    if (options.communicationService && segments.length === 4 && segments[3] === "communications" && request.method === "GET") { sendJson(response, 200, await options.communicationService.listApplication(session, applicationId)); return true; }
    if (options.communicationService && segments.length === 4 && segments[3] === "communications" && request.method === "POST") { sendJson(response, 201, await options.communicationService.createDraft(session, applicationId, await readJsonBody(request, 64 * 1024))); return true; }
    if (options.shortlistService && segments.length === 4 && segments[3] === "shortlist" && request.method === "GET") { sendJson(response, 200, await options.shortlistService.status(session, applicationId)); return true; }
    if (options.shortlistService && segments.length === 4 && segments[3] === "shortlist" && request.method === "PUT") { sendJson(response, 200, await options.shortlistService.add(session, applicationId)); return true; }
    if (options.shortlistService && segments.length === 4 && segments[3] === "shortlist" && request.method === "DELETE") { sendJson(response, 200, await options.shortlistService.remove(session, applicationId)); return true; }
    if (options.evaluationService && segments.length === 4 && segments[3] === "evaluations" && request.method === "GET") { sendJson(response, 200, await options.evaluationService.applicationHistory(session, applicationId)); return true; }
    if (options.interviewService && segments.length === 4 && segments[3] === "interviews" && request.method === "GET") { sendJson(response, 200, await options.interviewService.listApplication(session, applicationId)); return true; }
    if (options.documentProcessingService && segments.length === 4 && segments[3] === "processing" && request.method === "GET") { sendJson(response, 200, await options.documentProcessingService.list(session, applicationId)); return true; }
    if (options.documentProcessingService && segments.length === 6 && segments[3] === "documents" && segments[5] === "process" && request.method === "POST") { sendJson(response, 201, await options.documentProcessingService.reprocess(session, applicationId, parseId(segments[4]))); return true; }
    if (options.documentProcessingService && segments.length === 5 && segments[3] === "processing" && segments[4] && request.method === "POST") { const body = processingRetrySchema.parse(await readJsonBody(request, 16 * 1024)); sendJson(response, 200, await options.documentProcessingService.retry(session, applicationId, parseId(segments[4]), body)); return true; }
    if (segments.length === 3 && request.method === "GET") { sendJson(response, 200, await options.applicationService.details(session, applicationId)); return true; }
    if (segments.length === 4 && segments[3] === "status" && request.method === "PATCH") { sendJson(response, 200, await options.applicationService.changeStatus(session, applicationId, await readJsonBody(request, 16 * 1024))); return true; }
    if (segments.length === 4 && segments[3] === "notes" && request.method === "POST") { sendJson(response, 201, await options.applicationService.createNote(session, applicationId, await readJsonBody(request, 32 * 1024))); return true; }
    if (segments.length === 5 && segments[3] === "notes" && request.method === "PATCH") { sendJson(response, 200, await options.applicationService.updateNote(session, applicationId, parseId(segments[4]), await readJsonBody(request, 32 * 1024))); return true; }
    if (segments.length === 5 && segments[3] === "documents" && request.method === "GET") {
      const { row, stream } = await options.applicationService.getDocument(session, applicationId, parseId(segments[4]));
      const filename = encodeURIComponent(row.originalFilename);
      response.writeHead(200, { "content-type": "application/pdf", "content-length": row.fileSizeBytes, "content-disposition": `attachment; filename*=UTF-8''${filename}`, "cache-control": "private, no-store", "x-content-type-options": "nosniff" });
      await pipeline(stream, response);
      return true;
    }
  }
  if (segments[0] === "api" && segments[1] === "candidate-duplicate-suggestions" && segments[2] && segments[3] === "review" && request.method === "POST") {
    sendJson(response, 200, await options.applicationService.reviewDuplicate(session, parseId(segments[2]), await readJsonBody(request, 16 * 1024)));
    return true;
  }
  if (path.startsWith("/api/")) throw new ApiError(405, "method_not_allowed", "This method is not supported for the requested recruitment route.");
  return false;
}
