import { ChevronRight, House } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { navigationItems } from "@/components/layout/navigation";

export function Breadcrumbs() {
  const { pathname } = useLocation();
  const current = navigationItems.find((item) => item.to === pathname);
  const parent = pathname.startsWith("/applications/")
    ? { label: "Applications", to: "/applications" }
    : pathname.startsWith("/projects/")
      ? { label: "Recruitment Projects", to: "/projects" }
      : undefined;
  const label = current?.label
    ?? (pathname.startsWith("/applications/") ? "Application" : null)
    ?? (pathname.startsWith("/projects/") ? "Recruitment Project" : null)
    ?? "Workspace";
  return <nav aria-label="Breadcrumb" className="flex items-center gap-2.5 text-sm text-[#858b80]">
    <Link aria-label="Overview" className="inline-flex items-center hover:text-primary" to="/overview"><House aria-hidden="true" size={15} /></Link>
    {parent && <><ChevronRight aria-hidden="true" className="text-[#b6b9ae]" size={14} /><Link className="font-medium hover:text-primary" to={parent.to}>{parent.label}</Link></>}
    <ChevronRight aria-hidden="true" className="text-[#b6b9ae]" size={14} />
    <span aria-current="page" className="font-medium text-[#465044]">{label}</span>
  </nav>;
}
