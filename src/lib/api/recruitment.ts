import { apiClient } from "./client";

export type ProjectStatus = "draft" | "active" | "on_hold" | "closed" | "archived";
export type RecruitmentMode = "public" | "private";
export type ProjectConfiguration = {
  jobTitle: string; department: string | null; employmentType: "full_time" | "part_time" | "contract" | "temporary" | "internship";
  workArrangement: "on_site" | "hybrid" | "remote"; location: string | null; jobDescription: string;
  responsibilities: string[]; requiredQualifications: string[]; preferredQualifications: string[];
  experienceMinimumYears: number | null; experienceMaximumYears: number | null; educationRequirements: string[];
  applicationDeadline: string | null; criteria: Array<{ id: string; name: string; description: string; importance: "essential" | "important" | "useful" }>;
};
export type Project = {
  id: string; name: string; description: string | null; recruitmentMode: RecruitmentMode; status: ProjectStatus;
  configuration: ProjectConfiguration; publicId: string | null; applicationCount: number; createdAt: string; updatedAt: string;
};
export type Question = { id: string; questionText: string; questionType: "short_text" | "long_text" | "single_choice" | "multiple_choice" | "boolean"; required: boolean; displayOrder: number; options: Array<{ value: string; label: string }> | null };
export type ProjectDetail = Project & { configurationVersion: number; questions: Question[]; currentUserProjectRole: string; members: Array<{ id: string; userId: string; role: string }> };
export type ApplicationListItem = { id: string; status: string; source: string; sourceInformation: string | null; appliedAt: string; candidateId: string; candidateName: string | null; candidateEmail: string | null; candidatePhone: string | null; projectId: string; projectName: string };
export type ApplicationDetail = ApplicationListItem & { candidate: { fullName: string | null; email: string | null; phone: string | null }; project: { id: string; name: string; status: ProjectStatus; recruitmentMode: RecruitmentMode; currentUserProjectRole: "project_manager" | "reviewer" | "viewer" | null }; documents: Array<{ id: string; originalFilename: string; documentType: string; fileSizeBytes: number }>; answers: Array<{ id: string; questionText: string; questionType: string; value: unknown }>; notes: Array<{ id: string; body: string; authorUserId: string; createdAt: string; updatedAt: string }>; statusHistory: Array<{ fromStatus: string | null; toStatus: string; actorType: string; occurredAt: string }>; profileSnapshots: Array<{ id: string; version: number; createdAt: string }>; duplicateSuggestions: Array<{ id: string; candidateId: string; fullName: string | null; email: string | null; phone: string | null; signal: string; status: string }> };
export type PublicJob = { publicId: string; name: string; configuration: Pick<ProjectConfiguration, "jobTitle" | "department" | "employmentType" | "workArrangement" | "location" | "jobDescription" | "responsibilities" | "requiredQualifications" | "preferredQualifications" | "experienceMinimumYears" | "experienceMaximumYears" | "educationRequirements" | "applicationDeadline">; configurationVersion: number; questions: Question[] };
export type PageResult<T> = { items: T[]; total: number; page: number; pageSize: number };
export type DashboardSummary = { activeProjects: number; totalApplications: number; awaitingReview: number; shortlisted: number; recentProjects: Array<{ id: string; name: string; mode: RecruitmentMode; status: ProjectStatus; updatedAt: string; applicationCount: number }>; recentApplications: Array<{ id: string; status: string; appliedAt: string; candidateName: string | null; projectId: string; projectName: string }> };
export type ResumeProcessingJob = { id: string; documentId: string; status: string; stage: string; attemptCount: number; createdAt: string; updatedAt: string; completedAt: string | null; errorCode: string | null; message: string | null; pages: Array<{ pageNumber: number; status: string; method: string | null; confidence: number | null; errorCode: string | null }>; profiles: Array<{ id: string; version: number; profile: Record<string, unknown>; createdAt: string }> };
export type EvaluationCriterion = { id: string; name: string; description: string; weight: number; qualification: "required" | "preferred" };
export type EvaluationRubric = { criteria: EvaluationCriterion[]; instructions: string };
export type EvaluationBatchSummary = { id: string; status: string; selectedCount: number; rubricVersion: number; createdAt: string; completedAt: string | null; progress: { completed: number; failed: number } };
export type EvaluationEvidence = { id: string; evidence: { documentId?: string; documentVersion?: number; answerId?: string; questionId?: string; questionText?: string; page?: number; extractionMethod?: string; confidence?: number; quote?: string; span?: { start: number; end: number } } };
export type EvaluationResult = { findings: Array<{ criterionId: string; evidenceStatus: string; explanation: string; score: number | null; evidenceIds: string[] }>; strengths: Array<{ text: string; evidenceIds: string[] }>; missingQualifications: Array<{ criterionId: string; explanation: string; evidenceIds: string[] }>; uncertainties: Array<{ detail: string; evidenceIds: string[] }>; overallAssessment: string; calculatedScore: number | null; assessedWeight: number; unassessedWeight: number; fairnessWarnings: string[]; evidence: EvaluationEvidence[] };
export type EvaluationBatchDetail = EvaluationBatchSummary & { projectId: string; projectConfigurationVersion: number; items: Array<{ id: string; applicationId: string; profileVersion: number; status: string; attemptCount: number; errorCode: string | null }>; runs: Array<{ id: string; applicationId: string; profileSnapshotId: string; profileVersion: number; previousRunId: string | null; result: EvaluationResult; rubricSnapshot: EvaluationRubric; projectConfigurationSnapshot: Record<string, unknown>; createdAt: string }> };
export type ShortlistItem = { shortlistId: string; applicationId: string; projectId: string; projectName: string; candidateName: string | null; applicationStatus: string; source: string; appliedAt: string; shortlistedAt: string; latestEvaluation: { runId: string; calculatedScore: number | null; profileVersion: number; createdAt: string } | null };
export type ShortlistState = { shortlisted: boolean; addedAt: string | null; membershipId: string | null };
export type Interview = { id: string; projectId: string; applicationId: string; interviewType: "video" | "onsite" | "phone" | "other"; scheduledAt: string; location: string | null; meetingLink: string | null; interviewerName: string; interviewerEmail: string | null; instructions: string | null; status: "scheduled" | "completed" | "cancelled"; candidateName: string | null; latestFeedback: { id: string; version: number; feedback: { ratings: Array<{ criterion: string; rating: number; notes: string | null }>; overallNotes: string | null }; createdAt: string } | null };
export type InterviewScheduleInput = { interviewType: Interview["interviewType"]; scheduledAt: string; location: string | null; meetingLink: string | null; interviewerName: string; interviewerEmail: string | null; instructions: string | null };
export type Communication = { id: string; organizationId: string; projectId: string; applicationId: string; createdByUserId: string; updatedByUserId: string; recipientEmail: string; subject: string; body: string; status: "draft" | "sending" | "sent" | "simulated" | "failed"; approvedByUserId: string | null; approvedAt: string | null; idempotencyKey: string | null; deliveryProvider: string | null; sentByUserId: string | null; senderEmail: string | null; providerMessageId: string | null; sentAt: string | null; deliveryErrorCode: string | null; createdAt: string; updatedAt: string; candidateName?: string | null; projectName?: string };
export type CommunicationDraftInput = { recipientEmail: string; subject: string; body: string };
export type FairnessSummary = { evaluationActivity: { batchCount: number; runCount: number; batches: Array<{ id: string; status: string; rubricVersion: number; selectedCount: number; createdAt: string; completedAt: string | null }>; itemCounts: { completed: number; failed: number; pending: number } }; evidenceCoverage: { total: number; evidenced: number; missing: number; uncertain: number; unsupported: number; percentWithEvidenceReferences: number | null; basis: string }; missingInformation: { applicationsWithResume: number; applicationsWithProfile: number; missingFindingCount: number; byCriterion: Array<{ criterionId: string; count: number }> }; criteriaReview: { rubricVersion: number | null; criteria: Array<{ id: string; name: string; description: string; weight: number; qualification: string }>; flags: Array<{ criterionId: string; name: string; reason: string; advisory: true }>; guidance: string }; consistency: { basis: string; rubricGroups: Array<{ rubricVersion: number; criteria: Array<{ criterionId: string; applicationCount: number; scoredCount: number; evidenceLinkedCount: number; scoreRange: { min: number; max: number } | null; examples: Array<{ runId: string; applicationId: string; score: number | null; evidenceStatus: string; evidenceIds: string[]; explanation: string }> }> }> }; recentAuditEvents: AuditHistoryEvent[] };
export type AuditHistoryEvent = { id: string; eventType: string; actorType: string; actorUserId: string | null; resourceType: string; resourceId: string | null; occurredAt: string; metadata: Record<string, unknown> };
export type AuditHistoryPage = { events: AuditHistoryEvent[]; total: number; page: number; pageSize: number };

export const recruitmentApi = {
  dashboardSummary: () => apiClient.get<DashboardSummary>("/api/recruitment/summary"),
  projects: (query = "") => apiClient.get<PageResult<Project>>(`/api/projects${query ? `?${query}` : ""}`),
  project: (id: string) => apiClient.get<ProjectDetail>(`/api/projects/${id}`),
  createProject: (input: { name: string; description: string | null; recruitmentMode: RecruitmentMode }) => apiClient.post<Project>("/api/projects", input),
  updateProject: (id: string, input: { name?: string; description?: string | null; configuration?: ProjectConfiguration }) => apiClient.patch<Project>(`/api/projects/${id}`, input),
  projectStatus: (id: string, status: ProjectStatus) => apiClient.post<Project>(`/api/projects/${id}/status`, { status }),
  deleteProject: (id: string) => apiClient.delete<{ id: string; deleted: true; alreadyDeleted: boolean; deactivatedApplicationCount?: number }>(`/api/projects/${id}`),
  question: (id: string, input: Omit<Question, "id">) => apiClient.post<Question>(`/api/projects/${id}/questions`, input),
  updateQuestion: (projectId: string, questionId: string, input: Omit<Question, "id">) => apiClient.patch<Question>(`/api/projects/${projectId}/questions/${questionId}`, input),
  archiveQuestion: (projectId: string, questionId: string) => apiClient.delete<Question>(`/api/projects/${projectId}/questions/${questionId}`),
  reorderQuestions: (id: string, questionIds: string[]) => apiClient.post<{ questionIds: string[] }>(`/api/projects/${id}/questions/reorder`, { questionIds }),
  addMember: (id: string, userId: string, role: "project_manager" | "reviewer" | "viewer") => apiClient.post(`/api/projects/${id}/members`, { userId, role }),
  updateMember: (id: string, memberId: string, userId: string, role: "project_manager" | "reviewer" | "viewer") => apiClient.patch(`/api/projects/${id}/members/${memberId}`, { userId, role }),
  removeMember: (id: string, memberId: string) => apiClient.delete(`/api/projects/${id}/members/${memberId}`),
  applications: (query: string) => apiClient.get<PageResult<ApplicationListItem>>(`/api/applications?${query}`),
  application: (id: string) => apiClient.get<ApplicationDetail>(`/api/applications/${id}`),
  resumeProcessing: (id: string) => apiClient.get<ResumeProcessingJob[]>(`/api/applications/${id}/processing`),
  reprocessResume: (id: string, documentId: string) => apiClient.post(`/api/applications/${id}/documents/${documentId}/process`, {}),
  retryResumeProcessing: (id: string, jobId: string) => apiClient.post(`/api/applications/${id}/processing/${jobId}`, {}),
  evaluationRubric: (projectId: string) => apiClient.get<{ version: number | null; rubric: EvaluationRubric | null; updatedAt: string | null }>(`/api/projects/${projectId}/evaluation-rubric`),
  saveEvaluationRubric: (projectId: string, rubric: EvaluationRubric) => apiClient.put<{ version: number; rubric: EvaluationRubric; updatedAt: string }>(`/api/projects/${projectId}/evaluation-rubric`, rubric),
  evaluationCandidates: (projectId: string) => apiClient.get<Array<{ applicationId: string; candidateName: string; status: string; profileVersion: number | null; appliedAt: string; ready: boolean }>>(`/api/projects/${projectId}/evaluation-candidates`),
  evaluationBatches: (projectId: string) => apiClient.get<EvaluationBatchSummary[]>(`/api/projects/${projectId}/evaluation-batches`),
  startEvaluationBatch: (projectId: string, applicationIds: string[], idempotencyKey: string) => apiClient.post<{ id: string; status: string; selectedCount: number; reused: boolean }>(`/api/projects/${projectId}/evaluation-batches`, { applicationIds, idempotencyKey }),
  evaluationBatch: (batchId: string) => apiClient.get<EvaluationBatchDetail>(`/api/evaluation-batches/${batchId}`),
  applicationEvaluations: (applicationId: string) => apiClient.get<EvaluationBatchDetail["runs"]>(`/api/applications/${applicationId}/evaluations`),
  shortlist: (projectId: string) => apiClient.get<ShortlistItem[]>(`/api/shortlist?projectId=${encodeURIComponent(projectId)}`),
  shortlistStatus: (applicationId: string) => apiClient.get<ShortlistState>(`/api/applications/${applicationId}/shortlist`),
  addToShortlist: (applicationId: string) => apiClient.put<ShortlistState & { changed: boolean }>(`/api/applications/${applicationId}/shortlist`, {}),
  removeFromShortlist: (applicationId: string) => apiClient.delete<ShortlistState & { changed: boolean }>(`/api/applications/${applicationId}/shortlist`),
  projectInterviews: (projectId: string) => apiClient.get<Interview[]>(`/api/projects/${projectId}/interviews`),
  applicationInterviews: (applicationId: string) => apiClient.get<Interview[]>(`/api/applications/${applicationId}/interviews`),
  scheduleInterview: (projectId: string, input: InterviewScheduleInput & { applicationId: string }) => apiClient.post<Interview>(`/api/projects/${projectId}/interviews`, input),
  updateInterview: (interviewId: string, input: InterviewScheduleInput) => apiClient.put<Interview>(`/api/interviews/${interviewId}`, input),
  completeInterview: (interviewId: string) => apiClient.post<Interview>(`/api/interviews/${interviewId}/complete`, {}),
  cancelInterview: (interviewId: string) => apiClient.post<Interview>(`/api/interviews/${interviewId}/cancel`, {}),
  saveInterviewFeedback: (interviewId: string, feedback: { ratings: Array<{ criterion: string; rating: number; notes: string | null }>; overallNotes: string | null }) => apiClient.put(`/api/interviews/${interviewId}/feedback`, feedback),
  projectCommunications: (projectId: string) => apiClient.get<Array<{ communication: Communication; candidateName: string | null; projectName: string }>>(`/api/communications?projectId=${encodeURIComponent(projectId)}`),
  fairnessSummary: (projectId: string) => apiClient.get<FairnessSummary>(`/api/projects/${projectId}/fairness`),
  projectAudit: (projectId: string, query: URLSearchParams) => apiClient.get<AuditHistoryPage>(`/api/projects/${projectId}/audit?${query.toString()}`),
  projectAuditExportUrl: (projectId: string, query: URLSearchParams) => `/api/projects/${projectId}/audit/export?${query.toString()}`,
  applicationCommunications: (applicationId: string) => apiClient.get<Communication[]>(`/api/applications/${applicationId}/communications`),
  createCommunicationDraft: (applicationId: string, input: CommunicationDraftInput) => apiClient.post<Communication>(`/api/applications/${applicationId}/communications`, input),
  updateCommunicationDraft: (id: string, input: CommunicationDraftInput) => apiClient.put<Communication>(`/api/communications/${id}`, input),
  previewCommunication: (id: string) => apiClient.get<{ communication: Communication; previewHash: string }>(`/api/communications/${id}/preview`),
  approveAndSendCommunication: (id: string, input: { approvalConfirmed: true; previewHash: string; idempotencyKey: string }) => apiClient.post<{ communication: Communication; replayed: boolean }>(`/api/communications/${id}/approve-send`, input),
  retryEvaluationBatch: (batchId: string) => apiClient.post<{ id: string; status: string; retryCount: number }>(`/api/evaluation-batches/${batchId}/retry`, {}),
  applicationStatus: (id: string, status: string) => apiClient.patch<ApplicationDetail>(`/api/applications/${id}/status`, { status }),
  deleteApplication: (id: string) => apiClient.delete<{ id: string; deleted: true; alreadyDeleted: boolean }>(`/api/applications/${id}`),
  createNote: (id: string, body: string) => apiClient.post<ApplicationDetail["notes"][number]>(`/api/applications/${id}/notes`, { body }),
  updateNote: (id: string, noteId: string, body: string) => apiClient.patch<ApplicationDetail["notes"][number]>(`/api/applications/${id}/notes/${noteId}`, { body }),
  reviewDuplicate: (id: string, decision: "confirmed" | "dismissed") => apiClient.post(`/api/candidate-duplicate-suggestions/${id}/review`, { decision }),
  publicJob: (id: string) => apiClient.get<PublicJob>(`/api/public/jobs/${id}`),
  submitPublic: (id: string, input: unknown) => apiClient.post<{ confirmationReference: string; alreadySubmitted: boolean }>(`/api/public/jobs/${id}/applications`, input),
  startImport: (projectId: string) => apiClient.post<{ id: string }>(`/api/projects/${projectId}/import-sessions`, {}),
  importSession: (projectId: string, sessionId: string) => apiClient.get<{ records: Array<Record<string, unknown>>; status: string }>(`/api/projects/${projectId}/import-sessions/${sessionId}`),
  uploadImport: (projectId: string, sessionId: string, input: unknown, onProgress: (percent: number) => void) => apiClient.postWithProgress(`/api/projects/${projectId}/import-sessions/${sessionId}/files`, input, onProgress),
  updateImportRecord: (projectId: string, sessionId: string, recordId: string, input: unknown) => apiClient.patch(`/api/projects/${projectId}/import-sessions/${sessionId}/records/${recordId}`, input),
  discardImportRecord: (projectId: string, sessionId: string, recordId: string) => apiClient.delete(`/api/projects/${projectId}/import-sessions/${sessionId}/records/${recordId}`),
  confirmImport: (projectId: string, sessionId: string, recordIds: string[]) => apiClient.post(`/api/projects/${projectId}/import-sessions/${sessionId}/confirm`, { recordIds }),
  cancelImport: (projectId: string, sessionId: string) => apiClient.post(`/api/projects/${projectId}/import-sessions/${sessionId}/cancel`, {}),
};
