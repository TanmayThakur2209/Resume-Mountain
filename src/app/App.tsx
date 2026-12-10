import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "@/components/layout/AppShell";
import { DashboardPage } from "@/features/dashboard/DashboardPage";
import { FoundationPage } from "@/features/shared/FoundationPage";

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<DashboardPage />} />
          <Route path="projects" element={<FoundationPage title="Recruitment projects" />} />
          <Route path="applications" element={<FoundationPage title="Applications" />} />
          <Route path="evaluation" element={<FoundationPage title="AI evaluation" />} />
          <Route path="shortlist" element={<FoundationPage title="Shortlist" />} />
          <Route path="interviews" element={<FoundationPage title="Interviews" />} />
          <Route path="communications" element={<FoundationPage title="Communications" />} />
          <Route path="fairness-audit" element={<FoundationPage title="Fairness & audit" />} />
          <Route path="settings" element={<FoundationPage title="Settings" />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
