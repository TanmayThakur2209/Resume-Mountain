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
export type ApplicationDetail = ApplicationListItem & { candidate: { fullName: string | null; email: string | null; phone: string | null }; project: { id: string; name: string; status: ProjectStatus; recruitmentMode: RecruitmentMode }; documents: Array<{ id: string; originalFilename: string; documentType: string; fileSizeBytes: number }>; answers: Array<{ id: string; questionText: string; questionType: string; value: unknown }>; notes: Array<{ id: string; body: string; authorUserId: string; createdAt: string; updatedAt: string }>; statusHistory: Array<{ fromStatus: string | null; toStatus: string; actorType: string; occurredAt: string }>; profileSnapshots: Array<{ id: string; version: number; createdAt: string }>; duplicateSuggestions: Array<{ id: string; candidateId: string; fullName: string | null; email: string | null; phone: string | null; signal: string; status: string }> };
export type PublicJob = { publicId: string; name: string; configuration: Pick<ProjectConfiguration, "jobTitle" | "department" | "employmentType" | "workArrangement" | "location" | "jobDescription" | "responsibilities" | "requiredQualifications" | "preferredQualifications" | "experienceMinimumYears" | "experienceMaximumYears" | "educationRequirements" | "applicationDeadline">; configurationVersion: number; questions: Question[] };
export type PageResult<T> = { items: T[]; total: number; page: number; pageSize: number };
export type DashboardSummary = { activeProjects: number; totalApplications: number; awaitingReview: number; shortlisted: number; recentProjects: Array<{ id: string; name: string; mode: RecruitmentMode; status: ProjectStatus; updatedAt: string; applicationCount: number }>; recentApplications: Array<{ id: string; status: string; appliedAt: string; candidateName: string | null; projectId: string; projectName: string }> };

export const recruitmentApi = {
  dashboardSummary: () => apiClient.get<DashboardSummary>("/api/recruitment/summary"),
  projects: (query = "") => apiClient.get<PageResult<Project>>(`/api/projects${query ? `?${query}` : ""}`),
  project: (id: string) => apiClient.get<ProjectDetail>(`/api/projects/${id}`),
  createProject: (input: { name: string; description: string | null; recruitmentMode: RecruitmentMode }) => apiClient.post<Project>("/api/projects", input),
  updateProject: (id: string, input: { name?: string; description?: string | null; configuration?: ProjectConfiguration }) => apiClient.patch<Project>(`/api/projects/${id}`, input),
  projectStatus: (id: string, status: ProjectStatus) => apiClient.post<Project>(`/api/projects/${id}/status`, { status }),
  question: (id: string, input: Omit<Question, "id">) => apiClient.post<Question>(`/api/projects/${id}/questions`, input),
  updateQuestion: (projectId: string, questionId: string, input: Omit<Question, "id">) => apiClient.patch<Question>(`/api/projects/${projectId}/questions/${questionId}`, input),
  archiveQuestion: (projectId: string, questionId: string) => apiClient.delete<Question>(`/api/projects/${projectId}/questions/${questionId}`),
  reorderQuestions: (id: string, questionIds: string[]) => apiClient.post<{ questionIds: string[] }>(`/api/projects/${id}/questions/reorder`, { questionIds }),
  addMember: (id: string, userId: string, role: "project_manager" | "reviewer" | "viewer") => apiClient.post(`/api/projects/${id}/members`, { userId, role }),
  updateMember: (id: string, memberId: string, userId: string, role: "project_manager" | "reviewer" | "viewer") => apiClient.patch(`/api/projects/${id}/members/${memberId}`, { userId, role }),
  removeMember: (id: string, memberId: string) => apiClient.delete(`/api/projects/${id}/members/${memberId}`),
  applications: (query: string) => apiClient.get<PageResult<ApplicationListItem>>(`/api/applications?${query}`),
  application: (id: string) => apiClient.get<ApplicationDetail>(`/api/applications/${id}`),
  applicationStatus: (id: string, status: string) => apiClient.patch<ApplicationDetail>(`/api/applications/${id}/status`, { status }),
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
