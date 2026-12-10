export type RecruitmentMode = "Public" | "Private";
export type ProjectStatus = "Open" | "Draft" | "Paused" | "Evaluating";
export type ProjectRecord = { id: string; title: string; organization: string; mode: RecruitmentMode; status: ProjectStatus; applications: number; updated: string; location: string };
export type ApplicationStatus = "New" | "Reviewing" | "Shortlisted" | "Interview";
export type ApplicationRecord = { id: string; candidate: string; email: string; role: string; projectId: string; appliedAt: string; status: ApplicationStatus };
export type EvaluationRecord = { id: string; project: string; status: "Pending" | "In progress" | "Completed"; reviewed: number; total: number; updated: string };
export type EvaluationRun = { id: string; project: string; date: string; profiles: number; status: "Completed" | "Needs review"; rubric: string };
export type ShortlistRecord = { id: string; name: string; role: string; project: string; recommendation: string; evidence: string; status: string };
export type InterviewRecord = { id: string; candidate: string; role: string; project: string; stage: string; date: string; status: "Scheduled" | "Completed" | "Pending" };
export type CommunicationRecord = { id: string; candidate: string; project: string; subject: string; date: string; status: "Sent" | "Queued" | "Draft" };
export type AuditRecord = { id: string; event: string; actor: string; project: string; date: string; detail: string };

export const projects: ProjectRecord[] = [
  { id: "p-1", title: "Senior Product Designer", organization: "Northstar Studio", mode: "Public", status: "Open", applications: 56, updated: "Today, 9:40 AM", location: "Remote · North America" },
  { id: "p-2", title: "Climate Data Scientist", organization: "Terra Field Lab", mode: "Private", status: "Evaluating", applications: 42, updated: "Today, 8:15 AM", location: "Portland, OR · Hybrid" },
  { id: "p-3", title: "Community Programs Lead", organization: "Common Ground", mode: "Public", status: "Open", applications: 31, updated: "Yesterday", location: "Chicago, IL · Hybrid" },
  { id: "p-4", title: "People Operations Partner", organization: "Wildwood Collective", mode: "Private", status: "Draft", applications: 0, updated: "Dec 8, 2026", location: "Remote · United States" },
  { id: "p-5", title: "Research Operations Manager", organization: "Fieldnotes Health", mode: "Public", status: "Paused", applications: 18, updated: "Dec 6, 2026", location: "Boston, MA · On-site" },
];

export const applications: ApplicationRecord[] = [
  { id: "a-1", candidate: "Avery Morgan", email: "avery.morgan@example.test", role: "Senior Product Designer", projectId: "p-1", appliedAt: "Dec 11, 2026", status: "New" },
  { id: "a-2", candidate: "Jordan Lee", email: "jordan.lee@example.test", role: "Climate Data Scientist", projectId: "p-2", appliedAt: "Dec 10, 2026", status: "Reviewing" },
  { id: "a-3", candidate: "Sam Kim", email: "sam.kim@example.test", role: "Community Programs Lead", projectId: "p-3", appliedAt: "Dec 10, 2026", status: "Shortlisted" },
  { id: "a-4", candidate: "Riley Chen", email: "riley.chen@example.test", role: "Senior Product Designer", projectId: "p-1", appliedAt: "Dec 9, 2026", status: "Interview" },
  { id: "a-5", candidate: "Morgan Patel", email: "morgan.patel@example.test", role: "Climate Data Scientist", projectId: "p-2", appliedAt: "Dec 8, 2026", status: "New" },
  { id: "a-6", candidate: "Taylor Brooks", email: "taylor.brooks@example.test", role: "Community Programs Lead", projectId: "p-3", appliedAt: "Dec 7, 2026", status: "Reviewing" },
];

export const evaluationBatches: EvaluationRecord[] = [
  { id: "e-1", project: "Senior Product Designer", status: "Pending", reviewed: 0, total: 56, updated: "Ready to start" },
  { id: "e-2", project: "Climate Data Scientist", status: "In progress", reviewed: 19, total: 42, updated: "Sample progress only" },
  { id: "e-3", project: "Community Programs Lead", status: "Pending", reviewed: 0, total: 31, updated: "Ready to start" },
];

export const evaluationRuns: EvaluationRun[] = [
  { id: "run-1", project: "Senior Product Designer", date: "Dec 5, 2026", profiles: 24, status: "Completed", rubric: "Product design rubric · v1 (sample)" },
  { id: "run-2", project: "Climate Data Scientist", date: "Dec 3, 2026", profiles: 18, status: "Needs review", rubric: "Research criteria · v2 (sample)" },
];

export const shortlistedCandidates: ShortlistRecord[] = [
  { id: "s-1", name: "Sam Kim", role: "Community Programs Lead", project: "Common Ground", recommendation: "Strong evidence sample", evidence: "Program delivery and community partnership examples" , status: "Manager review" },
  { id: "s-2", name: "Riley Chen", role: "Senior Product Designer", project: "Northstar Studio", recommendation: "Evidence to explore", evidence: "Design systems and cross-functional work examples", status: "Manager review" },
  { id: "s-3", name: "Jordan Lee", role: "Climate Data Scientist", project: "Terra Field Lab", recommendation: "Strong evidence sample", evidence: "Geospatial analysis and reproducible research examples", status: "Manager review" },
];

export const interviews: InterviewRecord[] = [
  { id: "i-1", candidate: "Riley Chen", role: "Senior Product Designer", project: "Northstar Studio", stage: "Portfolio conversation", date: "Dec 15, 2026 · 10:30 AM", status: "Scheduled" },
  { id: "i-2", candidate: "Sam Kim", role: "Community Programs Lead", project: "Common Ground", stage: "Hiring manager conversation", date: "Dec 16, 2026 · 2:00 PM", status: "Scheduled" },
  { id: "i-3", candidate: "Jordan Lee", role: "Climate Data Scientist", project: "Terra Field Lab", stage: "Technical discussion", date: "Dec 9, 2026", status: "Completed" },
];

export const communications: CommunicationRecord[] = [
  { id: "c-1", candidate: "Riley Chen", project: "Northstar Studio", subject: "Interview invitation · sample", date: "Dec 10, 2026", status: "Sent" },
  { id: "c-2", candidate: "Sam Kim", project: "Common Ground", subject: "Interview invitation · sample", date: "Dec 10, 2026", status: "Draft" },
  { id: "c-3", candidate: "Jordan Lee", project: "Terra Field Lab", subject: "Interview follow-up · sample", date: "Dec 9, 2026", status: "Queued" },
];

export const auditEvents: AuditRecord[] = [
  { id: "h-1", event: "Project criteria edited", actor: "Workspace owner", project: "Senior Product Designer", date: "Dec 11, 2026 · 9:40 AM", detail: "Illustrative event · no production audit trail exists" },
  { id: "h-2", event: "Resume added to private project", actor: "Hiring manager", project: "Climate Data Scientist", date: "Dec 10, 2026 · 8:15 AM", detail: "Illustrative event · no candidate files are stored" },
  { id: "h-3", event: "Shortlist reviewed", actor: "Workspace owner", project: "Community Programs Lead", date: "Dec 9, 2026 · 3:20 PM", detail: "Illustrative event · not a real hiring decision" },
];
