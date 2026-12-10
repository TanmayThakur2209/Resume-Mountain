import { useMemo, useState } from "react";
import { CalendarDays, Layers3, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/EmptyState";
import { FilterControls } from "@/components/shared/FilterControls";
import { MockDataNotice } from "@/components/shared/MockDataNotice";
import { PageHeader } from "@/components/shared/PageHeader";
import { SearchInput } from "@/components/shared/SearchInput";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { interviews } from "@/features/mock-data";

export function InterviewsPage() {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("All statuses");
  const records = useMemo(() => interviews.filter((item) => `${item.candidate} ${item.role} ${item.project} ${item.stage}`.toLowerCase().includes(query.trim().toLowerCase()) && (status === "All statuses" || item.status === status)), [query, status]);
  return <>
    <PageHeader title="Interviews" description="Coordinate interview stages and keep candidate conversations prepared and consistent." />
    <MockDataNotice>Interview records below are sample data. Calendar, video, interview kits, candidate contact, and feedback are not connected; no invitation or call will be sent.</MockDataNotice>
    <section className="mb-7 rounded-2xl border border-line bg-[#fbfaf6] p-5 sm:p-6"><div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center"><div className="flex items-start gap-3"><span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-sage-pale text-sage-deep"><Layers3 size={21} /></span><div><h2 className="mb-1 mt-0 text-lg font-semibold text-[#3d453b]">Interview stages</h2><p className="m-0 max-w-2xl text-sm leading-6 text-[#747a70]">Each recruitment project can define its own stages. Stage configuration is a placeholder and does not change project workflows.</p></div></div><Button disabled variant="outline">Configure stages unavailable</Button></div></section>
    <div className="mb-5 grid gap-3 sm:grid-cols-[minmax(250px,1fr)_220px]"><SearchInput label="Search interviews" onChange={setQuery} placeholder="Search candidate, role, stage" value={query} /><FilterControls label="Status" onChange={setStatus} options={["All statuses", "Scheduled", "Completed", "Pending"].map((value) => ({ label: value, value }))} value={status} /></div>
    {records.length ? <div className="grid gap-4 xl:grid-cols-2">{records.map((interview) => <Card className="gap-0 rounded-2xl border-line bg-[#fbfaf6] py-0 shadow-sm" key={interview.id}><CardContent className="p-5"><div className="mb-4 flex items-start justify-between gap-3"><div><h3 className="mb-1 mt-0 text-lg font-semibold text-[#3d453b]">{interview.candidate}</h3><p className="m-0 text-sm text-[#747a70]">{interview.role} · {interview.project}</p></div><StatusBadge status={interview.status} /></div><div className="mb-3 flex items-center gap-2 text-sm font-medium text-[#4f584c]"><Video size={17} className="text-sage-deep" />{interview.stage}</div><div className="flex items-center gap-2 text-sm text-[#747a70]"><CalendarDays size={17} />{interview.date}</div><div className="mt-5 border-t border-[#eeece5] pt-4"><Button disabled size="sm" variant="outline">Interview details unavailable</Button></div></CardContent></Card>)}</div> : <EmptyState title="No matching interviews" description="No sample interview matches these filters. Projects without interview records will appear empty here." icon={CalendarDays} />}
  </>;
}
