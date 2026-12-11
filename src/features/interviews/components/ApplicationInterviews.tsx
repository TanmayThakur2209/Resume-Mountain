import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { recruitmentApi, type Interview } from "@/lib/api/recruitment";

export function ApplicationInterviews({ applicationId, projectId }: { applicationId: string; projectId: string }) {
  const [items, setItems] = useState<Interview[]>([]); const [error, setError] = useState("");
  useEffect(() => { void recruitmentApi.applicationInterviews(applicationId).then(setItems).catch(e => setError(e instanceof Error ? e.message : "Could not load interviews.")); }, [applicationId]);
  return <Card className="rounded-2xl border-line bg-[#fbfaf6]"><CardHeader><div className="flex items-center justify-between gap-2"><h2 className="m-0 text-lg font-semibold">Interviews</h2><Link className="text-sm underline" to={`/interviews?projectId=${projectId}`}>Manage interviews</Link></div><p className="m-0 text-sm text-muted-foreground">Interview feedback is manager-authored and separate from AI evaluation.</p></CardHeader><CardContent className="space-y-3">{error && <p role="alert" className="text-sm text-red-700">{error}</p>}{items.length ? items.map(item => <div key={item.id} className="rounded-xl border border-line bg-white p-3"><div className="flex items-start justify-between gap-3"><div><p className="m-0 font-medium">{item.interviewType} interview · {new Date(item.scheduledAt).toLocaleString()}</p><p className="mb-0 mt-1 text-sm text-muted-foreground">{item.interviewerName} · {item.location || (item.meetingLink ? "Online" : "Location pending")}</p></div><StatusBadge status={item.status} /></div>{item.latestFeedback && <p className="mb-0 mt-3 whitespace-pre-wrap text-sm">{item.latestFeedback.feedback.ratings.map(r => `${r.criterion}: ${r.rating}/5`).join(" · ")}{item.latestFeedback.feedback.overallNotes ? `\n${item.latestFeedback.feedback.overallNotes}` : ""}</p>}</div>) : <p className="m-0 flex items-center gap-2 text-sm text-muted-foreground"><CalendarDays size={16} /> No interview records for this application.</p>}</CardContent></Card>;
}
