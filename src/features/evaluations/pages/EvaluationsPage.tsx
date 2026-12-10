import { useMemo, useState } from "react";
import { Activity, Clock3, FileSearch } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { EmptyState } from "@/components/shared/EmptyState";
import { FilterControls } from "@/components/shared/FilterControls";
import { MockDataNotice } from "@/components/shared/MockDataNotice";
import { DataTable, type DataColumn } from "@/components/shared/DataTable";
import { PageHeader } from "@/components/shared/PageHeader";
import { EveAgentPanel } from "@/features/evaluations/components/EveAgentPanel";
import { SearchInput } from "@/components/shared/SearchInput";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { evaluationBatches, evaluationRuns, type EvaluationRun } from "@/features/mock-data";

const runColumns: DataColumn<EvaluationRun>[] = [
  { header: "Project", cell: (row) => <span className="font-medium">{row.project}</span> },
  { header: "Run date", cell: (row) => row.date },
  { header: "Profiles", cell: (row) => row.profiles },
  { header: "Rubric version", cell: (row) => row.rubric },
  { header: "Status", cell: (row) => <StatusBadge status={row.status} /> },
];

export function EvaluationsPage() {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("All statuses");
  const runs = useMemo(() => evaluationRuns.filter((run) => run.project.toLowerCase().includes(query.toLowerCase().trim()) && (status === "All statuses" || run.status === status)), [query, status]);
  const ready = evaluationBatches.filter((batch) => batch.status === "Pending").length;
  return <>
    <PageHeader title="AI evaluation" description="Track manager-triggered evaluation batches and inspect prior run records." />
    <MockDataNotice>No real AI evaluations are connected. All progress and prior runs below are illustrative sample records; no model is currently reviewing candidates.</MockDataNotice>
    <EveAgentPanel />
    <div className="mb-6 grid gap-4 sm:grid-cols-3">
      {[{ label: "Batches awaiting manager action", value: String(ready), icon: Clock3 }, { label: "Sample profiles in progress", value: "19", icon: Activity }, { label: "Previous sample runs", value: String(evaluationRuns.length), icon: FileSearch }].map(({ label, value, icon: Icon }) => <Card className="gap-0 rounded-xl border-line bg-[#fbfaf6] py-0" key={label}><CardContent className="flex items-center gap-4 p-5"><span className="flex size-11 items-center justify-center rounded-xl bg-sage-pale text-sage-deep"><Icon size={21} /></span><div><div className="text-sm text-[#747a70]">{label}</div><div className="mt-1 text-2xl font-semibold text-[#384337]">{value}</div></div></CardContent></Card>)}
    </div>
    <section className="mb-8"><div className="mb-4"><h2 className="m-0 text-xl font-semibold text-[#3d453b]">Pending evaluation batches</h2><p className="mb-0 mt-1 text-sm text-[#747a70]">Evaluation starts only after an explicit, authorized manager action. Batch controls are not connected.</p></div>
      <div className="grid gap-4 xl:grid-cols-2">{evaluationBatches.map((batch) => <Card className="gap-0 rounded-2xl border-line bg-[#fbfaf6] py-0" key={batch.id}><CardContent className="p-5"><div className="mb-4 flex items-start justify-between gap-3"><div><h3 className="mb-1 mt-0 text-base font-semibold text-[#41493e]">{batch.project}</h3><p className="m-0 text-sm text-[#747a70]">{batch.total} profiles · {batch.updated}</p></div><StatusBadge status={batch.status} /></div><Progress aria-label={`${batch.project} sample progress: ${batch.reviewed} of ${batch.total}`} className="h-2 bg-[#ecebe4] [&_[data-slot=progress-indicator]]:bg-sage" value={batch.total ? (batch.reviewed / batch.total) * 100 : 0} /><div className="mt-2 flex justify-between text-xs text-[#747a70]"><span>{batch.reviewed} reviewed</span><span>{batch.total - batch.reviewed} remaining</span></div></CardContent></Card>)}</div>
    </section>
    <section><div className="mb-4 flex flex-col justify-between gap-4 md:flex-row md:items-end"><div><h2 className="m-0 text-xl font-semibold text-[#3d453b]">Previous sample runs</h2><p className="mb-0 mt-1 text-sm text-[#747a70]">Illustrative history only; these are not stored evaluation results.</p></div><div className="grid gap-3 sm:grid-cols-[minmax(220px,1fr)_190px]"><SearchInput label="Search evaluation runs" onChange={setQuery} placeholder="Search project" value={query} /><FilterControls label="Status" onChange={setStatus} options={["All statuses", "Completed", "Needs review"].map((value) => ({ label: value, value }))} value={status} /></div></div>
      {runs.length ? <DataTable columns={runColumns} getRowKey={(row) => row.id} rows={runs} /> : <EmptyState title="No matching runs" description="Try another project name or status." />}
    </section>
  </>;
}
