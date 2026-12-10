import { useMemo, useState } from "react";
import { ClipboardList } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";
import { FilterControls } from "@/components/shared/FilterControls";
import { MockDataNotice } from "@/components/shared/MockDataNotice";
import { DataTable, type DataColumn } from "@/components/shared/DataTable";
import { PageHeader } from "@/components/shared/PageHeader";
import { SearchInput } from "@/components/shared/SearchInput";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { applications, type ApplicationRecord } from "@/features/mock-data";

const columns: DataColumn<ApplicationRecord>[] = [
  { header: "Candidate", cell: (row) => <div><div className="font-semibold text-[#3f493d]">{row.candidate}</div><div className="mt-1 text-xs text-[#81877d]">{row.email}</div></div> },
  { header: "Applied role", cell: (row) => row.role },
  { header: "Applied", cell: (row) => row.appliedAt },
  { header: "Status", cell: (row) => <StatusBadge status={row.status} /> },
];

export function ApplicationsPage() {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("All statuses");
  const filtered = useMemo(() => applications.filter((application) => `${application.candidate} ${application.email} ${application.role}`.toLowerCase().includes(query.trim().toLowerCase()) && (status === "All statuses" || application.status === status)), [query, status]);
  return <>
    <PageHeader title="Applications" description="Review submitted applications across your recruitment projects." />
    <MockDataNotice>Every candidate and application shown here is sample data. No resumes, candidate profiles, or live application records are connected.</MockDataNotice>
    <div className="mb-5 grid gap-3 sm:grid-cols-[minmax(250px,1fr)_220px]"><SearchInput label="Search applications" onChange={setQuery} placeholder="Search candidate or role" value={query} /><FilterControls label="Status" onChange={setStatus} options={["All statuses", "New", "Reviewing", "Shortlisted", "Interview"].map((value) => ({ label: value, value }))} value={status} /></div>
    {filtered.length ? <DataTable columns={columns} getRowKey={(row) => row.id} rows={filtered} /> : <EmptyState title="No matching applications" description="Change the search or status filter to see sample records." icon={ClipboardList} />}
  </>;
}
