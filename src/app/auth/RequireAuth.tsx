import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "./AuthProvider";

export function RequireAuth({ children }: { children: ReactNode }) {
  const { status, error, refresh } = useAuth();
  const location = useLocation();

  if (status === "loading") {
    return <div className="flex min-h-dvh items-center justify-center bg-paper text-sm text-muted-foreground" role="status"><LoaderCircle className="mr-2 animate-spin" size={17} />Checking your session…</div>;
  }

  if (status === "error") {
    return <main className="flex min-h-dvh items-center justify-center bg-paper px-5"><section className="max-w-md rounded-2xl border border-line bg-[#fbfaf6] p-7 text-center"><h1 className="text-xl font-semibold text-[#3d453b]">Workspace unavailable</h1><p className="mt-2 text-sm text-[#747a70]">{error}</p><Button className="mt-4" onClick={() => void refresh()}>Try again</Button></section></main>;
  }

  if (status === "unauthenticated") {
    return <Navigate replace state={{ from: { pathname: location.pathname, search: location.search, hash: location.hash } }} to="/login" />;
  }

  return children;
}
