import { useMemo, useState } from "react";
import { Check, MessageSquareText, Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/EmptyState";
import { FilterControls } from "@/components/shared/FilterControls";
import { MockDataNotice } from "@/components/shared/MockDataNotice";
import { PageHeader } from "@/components/shared/PageHeader";
import { SearchInput } from "@/components/shared/SearchInput";
import { shortlistedCandidates } from "@/features/mock-data";

export function ShortlistPage() {
  const [query, setQuery] = useState("");
  const [recommendation, setRecommendation] = useState("All labels");
  const records = useMemo(() => shortlistedCandidates.filter((candidate) => `${candidate.name} ${candidate.role} ${candidate.project}`.toLowerCase().includes(query.trim().toLowerCase()) && (recommendation === "All labels" || candidate.recommendation === recommendation)), [query, recommendation]);
  return <>
    <PageHeader title="Shortlist" description="A separate review space for candidates a manager has chosen to revisit." />
    <MockDataNotice>These sample recommendation labels are illustrative only. They are not real hiring decisions, and no candidate has been automatically shortlisted by AI.</MockDataNotice>
    <div className="mb-5 grid gap-3 sm:grid-cols-[minmax(250px,1fr)_240px]"><SearchInput label="Search shortlist" onChange={setQuery} placeholder="Search candidate, role, project" value={query} /><FilterControls label="Sample label" onChange={setRecommendation} options={["All labels", ...new Set(shortlistedCandidates.map((item) => item.recommendation))].map((value) => ({ label: value, value }))} value={recommendation} /></div>
    {records.length ? <div className="grid gap-4 xl:grid-cols-2">{records.map((candidate) => <Card className="gap-0 rounded-2xl border-line bg-[#fbfaf6] py-0 shadow-sm" key={candidate.id}>
      <CardHeader className="flex flex-row items-start gap-4 px-5 pb-3 pt-5"><span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-[#e7d8c5] font-mono text-sm font-semibold text-[#6e5743]">{candidate.name.split(" ").map((part) => part[0]).join("")}</span><div className="min-w-0 flex-1"><h2 className="mb-1 mt-0 text-lg font-semibold text-[#3d453b]">{candidate.name}</h2><p className="m-0 text-sm text-[#747a70]">{candidate.role} · {candidate.project}</p></div><Badge className="gap-1.5 border border-[#e7ddca] bg-[#f1ebdf] text-xs text-[#806f4f]"><Star size={13} />Sample</Badge></CardHeader>
      <CardContent className="px-5 pb-5"><div className="rounded-lg border border-[#e8e6dd] bg-[#f6f5ef] p-4"><div className="mb-2 text-sm font-semibold text-[#4b5847]">{candidate.recommendation}</div><p className="m-0 text-sm leading-6 text-[#747a70]">Example evidence to explore: {candidate.evidence}. This illustrative label does not represent a real model recommendation.</p></div><div className="mt-4 flex items-center justify-between gap-3"><span className="inline-flex items-center gap-2 text-xs text-[#747a70]"><Check size={15} />{candidate.status} required</span><Button disabled size="sm" variant="outline"><MessageSquareText size={15} />Review unavailable</Button></div></CardContent>
    </Card>)}</div> : <EmptyState title="No matching candidates" description="Try another search or sample recommendation label." icon={Star} />}
  </>;
}
