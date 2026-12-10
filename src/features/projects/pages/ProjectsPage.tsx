import { useMemo, useState } from "react";
import { BriefcaseBusiness, MapPin, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/EmptyState";
import { FilterControls } from "@/components/shared/FilterControls";
import { MockDataNotice } from "@/components/shared/MockDataNotice";
import { PageHeader } from "@/components/shared/PageHeader";
import { SearchInput } from "@/components/shared/SearchInput";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { projects } from "@/features/mock-data";

export function ProjectsPage() {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("All statuses");
  const [mode, setMode] = useState("All modes");
  const filtered = useMemo(() => projects.filter((project) => {
    const text = `${project.title} ${project.organization} ${project.location}`.toLowerCase();
    return text.includes(query.trim().toLowerCase()) && (status === "All statuses" || project.status === status) && (mode === "All modes" || project.mode === mode);
  }), [query, status, mode]);

  return <>
    <PageHeader title="Recruitment projects" description="Keep each search organized, from the first application through manager review." action={<Badge className="border border-[#e7ddca] bg-[#f1ebdf] px-3 py-1.5 text-xs text-[#806f4f]">Sample workspace</Badge>} />
    <MockDataNotice>These projects and application totals are sample data for interface review. Project creation, publishing, and candidate intake are not connected.</MockDataNotice>
    <div className="mb-5 grid gap-3 sm:grid-cols-[minmax(220px,1fr)_190px_170px]"><SearchInput label="Search projects" onChange={setQuery} placeholder="Search title, organization, location" value={query} /><FilterControls label="Status" onChange={setStatus} options={["All statuses", "Open", "Draft", "Paused", "Evaluating"].map((value) => ({ label: value, value }))} value={status} /><FilterControls label="Mode" onChange={setMode} options={["All modes", "Public", "Private"].map((value) => ({ label: value, value }))} value={mode} /></div>
    {filtered.length === 0 ? <EmptyState title="No matching projects" description="Try another search or clear one of the filters." icon={BriefcaseBusiness} /> : <div className="grid gap-4 xl:grid-cols-2">
      {filtered.map((project) => <Card className="gap-0 rounded-2xl border-line bg-[#fbfaf6] py-0 shadow-sm transition hover:border-[#d5dbcf]" key={project.id}>
        <CardHeader className="flex flex-row items-start justify-between gap-4 px-5 pb-3 pt-5">
          <div className="flex min-w-0 items-start gap-3"><span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-sage-pale text-sage-deep"><BriefcaseBusiness aria-hidden="true" size={21} /></span><div className="min-w-0"><p className="mb-1 mt-0 text-sm text-[#81877d]">{project.organization}</p><h2 className="m-0 text-lg font-semibold tracking-tight text-[#394238]">{project.title}</h2></div></div>
          <StatusBadge status={project.status === "Evaluating" ? "In progress" : project.status} />
        </CardHeader>
        <CardContent className="px-5 pb-5">
          <div className="mb-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-[#747a70]"><span className="inline-flex items-center gap-2"><MapPin size={16} />{project.location}</span><span className="inline-flex items-center gap-2"><Users size={16} />{project.applications} applications</span></div>
          <div className="flex items-center justify-between border-t border-[#eeece5] pt-4"><span className="inline-flex items-center gap-2 text-sm text-[#747a70]"><span className={`rounded-md px-2.5 py-1 text-xs font-medium ${project.mode === "Public" ? "bg-[#eaf0e6] text-[#5d7759]" : "bg-[#f1ebdf] text-[#806f4f]"}`}>{project.mode} recruitment</span>Updated {project.updated.toLowerCase()}</span><Button disabled size="sm" variant="outline">Details unavailable</Button></div>
        </CardContent>
      </Card>)}
    </div>}
  </>;
}
