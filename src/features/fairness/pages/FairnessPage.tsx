import { useMemo, useState } from "react";
import { AlertCircle, BookOpenCheck, ShieldCheck } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/EmptyState";
import { FilterControls } from "@/components/shared/FilterControls";
import { MockDataNotice } from "@/components/shared/MockDataNotice";
import { DataTable, type DataColumn } from "@/components/shared/DataTable";
import { PageHeader } from "@/components/shared/PageHeader";
import { SearchInput } from "@/components/shared/SearchInput";
import { auditEvents, type AuditRecord } from "@/features/mock-data";

const columns: DataColumn<AuditRecord>[] = [
  { header: "Event", cell: (row) => <div><div className="font-medium text-[#3f493d]">{row.event}</div><div className="mt-1 text-xs text-[#81877d]">{row.detail}</div></div> },
  { header: "Actor", cell: (row) => row.actor },
  { header: "Project", cell: (row) => row.project },
  { header: "Date", cell: (row) => row.date },
];

export function FairnessPage() {
  const [query, setQuery] = useState("");
  const [project, setProject] = useState("All projects");
  const rows = useMemo(() => auditEvents.filter((event) => `${event.event} ${event.actor} ${event.project}`.toLowerCase().includes(query.trim().toLowerCase()) && (project === "All projects" || event.project === project)), [query, project]);
  const projects = ["All projects", ...new Set(auditEvents.map((event) => event.project))];
  return <>
    <PageHeader title="Fairness & audit" description="Review evidence quality, missing information, and the history of manager-controlled activity." />
    <MockDataNotice>All indicators and audit entries on this page are illustrative sample data. They are not real fairness assessments, legal compliance findings, or a production audit trail.</MockDataNotice>
    <div className="mb-7 grid gap-4 md:grid-cols-3">
      {[{ title: "Evidence coverage", value: "82%", description: "Illustrative source references present", icon: BookOpenCheck, tone: "bg-sage-pale text-sage-deep" }, { title: "Missing information", value: "14", description: "Sample profiles with incomplete fields", icon: AlertCircle, tone: "bg-[#f3eee4] text-[#8a7755]" }, { title: "Review controls", value: "Illustrative", description: "Fairness checks are not connected", icon: ShieldCheck, tone: "bg-[#f1ebdf] text-[#806f4f]" }].map(({ title, value, description, icon: Icon, tone }) => <Card className="gap-0 rounded-2xl border-line bg-[#fbfaf6] py-0" key={title}><CardContent className="flex items-start gap-4 p-5"><span className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${tone}`}><Icon size={21} /></span><div><h2 className="mb-1 mt-0 text-base font-semibold text-[#41493e]">{title}</h2><div className="text-2xl font-semibold text-[#3d453b]">{value}</div><p className="mb-0 mt-1 text-sm leading-5 text-[#747a70]">{description}</p></div></CardContent></Card>)}
    </div>
    <section className="mb-8 rounded-2xl border border-[#dce5d8] bg-[#f3f6f0] p-5 sm:p-6"><h2 className="mb-2 mt-0 text-lg font-semibold text-[#3d453b]">What this workspace is designed to support</h2><ul className="mb-0 mt-0 grid gap-2 pl-5 text-sm leading-6 text-[#5f6b5b] sm:grid-cols-2"><li>Use consistent, job-related selection criteria.</li><li>Keep source evidence and missing information visible.</li><li>Keep protected attributes out of scoring.</li><li>Leave decisions and candidate contact to authorized people.</li></ul><p className="mb-0 mt-4 text-xs leading-5 text-[#747a70]">These are product principles, not a claim that fairness checks have been implemented or validated.</p></section>
    <section><div className="mb-4 flex flex-col justify-between gap-4 md:flex-row md:items-end"><div><h2 className="m-0 text-xl font-semibold text-[#3d453b]">Sample audit history</h2><p className="mb-0 mt-1 text-sm text-[#747a70]">Illustrative events only. Real audit history is not connected.</p></div><div className="grid gap-3 sm:grid-cols-[minmax(220px,1fr)_230px]"><SearchInput label="Search audit events" onChange={setQuery} placeholder="Search event or actor" value={query} /><FilterControls label="Project" onChange={setProject} options={projects.map((value) => ({ label: value, value }))} value={project} /></div></div>
      {rows.length ? <DataTable columns={columns} getRowKey={(row) => row.id} rows={rows} /> : <EmptyState title="No matching events" description="Try a different event, actor, or project." />}
    </section>
  </>;
}
