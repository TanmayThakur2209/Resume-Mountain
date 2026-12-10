export const overviewMetrics = [
  { label: "Active projects", value: "08", detail: "+2 this month", trend: "up" as const },
  { label: "Applications", value: "284", detail: "Across all projects", trend: "neutral" as const },
  { label: "Pending evaluation", value: "48", detail: "2 batches ready", trend: "attention" as const },
  { label: "Shortlisted", value: "21", detail: "Across 5 projects", trend: "neutral" as const },
];

export const activeProjects = [
  { name: "Senior Product Designer", company: "Northstar Studio", initials: "N", color: "sage", applicants: 56, stage: "Reviewing", progress: 72, updated: "Updated 2h ago" },
  { name: "Climate Data Scientist", company: "Terra Field Lab", initials: "T", color: "ochre", applicants: 82, stage: "Accepting", progress: 45, updated: "Updated yesterday" },
  { name: "Community Programs Lead", company: "Common Ground", initials: "C", color: "plum", applicants: 31, stage: "Evaluation ready", progress: 88, updated: "Updated 3h ago" },
];

export const recentActivity = [
  { initials: "AM", name: "Avery Morgan", action: "submitted an application", project: "Senior Product Designer", time: "12 min ago", color: "peach" },
  { initials: "JL", name: "Jordan Lee", action: "was added to the shortlist", project: "Climate Data Scientist", time: "1 hour ago", color: "blue" },
  { initials: "SK", name: "Sam Kim", action: "completed an interview", project: "Community Programs Lead", time: "Yesterday", color: "green" },
];

export const recentProjects = [
  { title: "Senior Product Designer", company: "Northstar Studio", count: 56, initials: "N", color: "sage", status: "Active" },
  { title: "Climate Data Scientist", company: "Terra Field Lab", count: 82, initials: "T", color: "ochre", status: "Active" },
  { title: "People Operations Partner", company: "Wildwood Collective", count: 24, initials: "W", color: "blue", status: "Draft" },
];

export const evaluationBatches = [
  { project: "Senior Product Designer", reviewed: 38, total: 56, value: 68, tint: "sage" },
  { project: "Climate Data Scientist", reviewed: 19, total: 42, value: 45, tint: "ochre" },
];
