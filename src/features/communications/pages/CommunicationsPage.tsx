import { useMemo, useState } from "react";
import { Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/EmptyState";
import { FilterControls } from "@/components/shared/FilterControls";
import { MockDataNotice } from "@/components/shared/MockDataNotice";
import { DataTable, type DataColumn } from "@/components/shared/DataTable";
import { PageHeader } from "@/components/shared/PageHeader";
import { SearchInput } from "@/components/shared/SearchInput";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { communications, type CommunicationRecord } from "@/features/mock-data";

const columns: DataColumn<CommunicationRecord>[] = [
  { header: "Candidate", cell: (row) => <span className="font-medium">{row.candidate}</span> },
  { header: "Project", cell: (row) => row.project },
  { header: "Subject", cell: (row) => row.subject },
  { header: "Date", cell: (row) => row.date },
  { header: "Status", cell: (row) => <StatusBadge status={row.status} /> },
];

export function CommunicationsPage() {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("All statuses");
  const rows = useMemo(() => communications.filter((item) => `${item.candidate} ${item.project} ${item.subject}`.toLowerCase().includes(query.trim().toLowerCase()) && (status === "All statuses" || item.status === status)), [query, status]);
  return <>
    <PageHeader title="Communications" description="Review the communication history associated with sample candidates and projects." action={<StatusBadge status="Not connected" />} />
    <MockDataNotice>Gmail is not connected. These messages are illustrative records only. Any real candidate invitation will require manager initiation, approval, and an audit record.</MockDataNotice>
    <section className="mb-5 flex flex-col justify-between gap-4 rounded-xl border border-line bg-[#fbfaf6] p-5 sm:flex-row sm:items-center"><div className="flex items-start gap-3"><span className="flex size-10 items-center justify-center rounded-lg bg-sage-pale text-sage-deep"><Mail size={19} /></span><div><h2 className="mb-1 mt-0 text-base font-semibold text-[#41493e]">Gmail integration</h2><p className="m-0 text-sm text-[#747a70]">Connect and approve messages are not available in this foundation.</p></div></div><Button disabled>Connect Gmail unavailable</Button></section>
    <div className="mb-5 grid gap-3 sm:grid-cols-[minmax(250px,1fr)_220px]"><SearchInput label="Search communications" onChange={setQuery} placeholder="Search candidate or subject" value={query} /><FilterControls label="Status" onChange={setStatus} options={["All statuses", "Sent", "Queued", "Draft"].map((value) => ({ label: value, value }))} value={status} /></div>
    {rows.length ? <DataTable columns={columns} getRowKey={(row) => row.id} rows={rows} /> : <EmptyState title="No matching messages" description="Try a different candidate, project, or message status." icon={Mail} />}
  </>;
}
