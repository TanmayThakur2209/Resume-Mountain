import { createBrowserRouter, Navigate } from "react-router-dom";
import { AppShell } from "@/components/layout/AppShell";

function RouteLoadingFallback() {
  return <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground" role="status">Loading workspace…</div>;
}

export const router = createBrowserRouter([
  {
    element: <AppShell />,
    HydrateFallback: RouteLoadingFallback,
    children: [
      { path: "/", element: <Navigate to="/overview" replace /> },
      { path: "/overview", lazy: async () => ({ Component: (await import("@/features/dashboard/DashboardPage")).DashboardPage }) },
      { path: "/projects", lazy: async () => ({ Component: (await import("@/features/projects/pages/ProjectsPage")).ProjectsPage }) },
      { path: "/applications", lazy: async () => ({ Component: (await import("@/features/applications/pages/ApplicationsPage")).ApplicationsPage }) },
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
