import { createBrowserRouter, Navigate } from "react-router-dom";
import { AppShell } from "@/components/layout/AppShell";
import { RequireAuth } from "@/app/auth/RequireAuth";

function ProtectedAppShell() {
  return <RequireAuth><AppShell /></RequireAuth>;
}

function RouteLoadingFallback() {
  return <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground" role="status">Loading workspace…</div>;
}

export const router = createBrowserRouter([
  { path: "/login", lazy: async () => ({ Component: (await import("@/features/auth/pages/LoginPage")).LoginPage }) },
  { path: "/jobs/:publicId", lazy: async () => ({ Component: (await import("@/features/projects/pages/PublicJobPage")).PublicJobPage }) },
  {
    element: <ProtectedAppShell />,
    HydrateFallback: RouteLoadingFallback,
    children: [
      { path: "/", element: <Navigate to="/overview" replace /> },
      { path: "/overview", lazy: async () => ({ Component: (await import("@/features/dashboard/DashboardPage")).DashboardPage }) },
      { path: "/projects", lazy: async () => ({ Component: (await import("@/features/projects/pages/ProjectsPage")).ProjectsPage }) },
      { path: "/projects/:projectId", lazy: async () => ({ Component: (await import("@/features/projects/pages/ProjectDetailPage")).ProjectDetailPage }) },
      { path: "/applications", lazy: async () => ({ Component: (await import("@/features/applications/pages/ApplicationsPage")).ApplicationsPage }) },
      { path: "/applications/:applicationId", lazy: async () => ({ Component: (await import("@/features/applications/pages/ApplicationDetailPage")).ApplicationDetailPage }) },
      { path: "/evaluations", lazy: async () => ({ Component: (await import("@/features/evaluations/pages/EvaluationsPage")).EvaluationsPage }) },
      { path: "/shortlist", lazy: async () => ({ Component: (await import("@/features/shortlist/pages/ShortlistPage")).ShortlistPage }) },
      { path: "/interviews", lazy: async () => ({ Component: (await import("@/features/interviews/pages/InterviewsPage")).InterviewsPage }) },
      { path: "/communications", lazy: async () => ({ Component: (await import("@/features/communications/pages/CommunicationsPage")).CommunicationsPage }) },
      { path: "/fairness", lazy: async () => ({ Component: (await import("@/features/fairness/pages/FairnessPage")).FairnessPage }) },
      { path: "/settings", lazy: async () => ({ Component: (await import("@/features/settings/pages/SettingsPage")).SettingsPage }) },
      { path: "*", lazy: async () => ({ Component: (await import("@/features/shared/NotFoundPage")).NotFoundPage }) },
    ],
  },
]);
