import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { BookmarkCheck, FileText, Plus, Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { recruitmentApi, type Project, type ShortlistItem } from "@/lib/api/recruitment";
import { ShortlistAction } from "../components/ShortlistAction";

export function ShortlistPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectId, setProjectId] = useState("");
  const [records, setRecords] = useState<ShortlistItem[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    void recruitmentApi.projects("pageSize=100").then((result) => {
      if (!current) return;
      setProjects(result.items);
      setProjectId((selected) => selected || result.items[0]?.id || "");
    }).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Projects could not be loaded."))
      .finally(() => { if (current) setLoadingProjects(false); });
    return () => { current = false; };
  }, []);

  async function loadShortlist() {
    if (!projectId) { setRecords([]); return; }
    setLoading(true); setError("");
    try { setRecords(await recruitmentApi.shortlist(projectId)); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "The shortlist could not be loaded."); }
    finally { setLoading(false); }
  }

  useEffect(() => { void loadShortlist(); }, [projectId]);

  return <>
    <PageHeader title="Shortlist" description="Applications a manager has explicitly chosen to revisit. Shortlist membership does not change application status." />
    {error && <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-800" role="alert">{error}</p>}
    <div className="mb-5 flex flex-wrap items-center gap-3">
      <label className="grid min-w-56 gap-1 text-xs font-mono uppercase tracking-wide text-muted-foreground">Recruitment project
        <select aria-label="Filter shortlist by project" className="h-10 rounded-lg border border-line bg-white px-3 font-sans text-sm normal-case tracking-normal text-foreground" disabled={loadingProjects || !projects.length} onChange={(event) => setProjectId(event.target.value)} value={projectId}>
          {!projects.length && <option value="">No projects available</option>}
          {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
        </select>
      </label>
      <Badge className="mt-5 gap-1 border border-[#e7ddca] bg-[#f1ebdf] text-[#806f4f]"><BookmarkCheck size={13} /> MANAGER CONTROLLED</Badge>
    </div>
    {loading && <p className="text-sm text-muted-foreground" role="status">Loading shortlist…</p>}
    {!loading && records.length > 0 && <div className="grid gap-4 xl:grid-cols-2">{records.map((record) => <ShortlistCard key={record.shortlistId} record={record} onChanged={() => void loadShortlist()} />)}</div>}
    {!loading && !records.length && <EmptyState title={projectId ? "No shortlisted applications" : "No recruitment projects"} description={projectId ? "Managers add applications to this list from an application or evaluation view." : "Create or join a project to review its shortlist."} icon={Star} />}
  </>;
}

function ShortlistCard({ record, onChanged }: { record: ShortlistItem; onChanged: () => void }) {
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [noteMessage, setNoteMessage] = useState("");

  async function addNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!note.trim()) return;
    setSaving(true); setNoteMessage("");
    try {
      await recruitmentApi.createNote(record.applicationId, note);
      setNote(""); setNoteMessage("Note saved to this application.");
    } catch (reason) { setNoteMessage(reason instanceof Error ? reason.message : "The note could not be saved."); }
    finally { setSaving(false); }
  }

  return <Card className="gap-0 rounded-2xl border-line bg-[#fbfaf6] py-0 shadow-sm">
    <CardHeader className="flex flex-row items-start gap-4 px-5 pb-3 pt-5">
      <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-[#e7d8c5] font-mono text-sm font-semibold text-[#6e5743]">{(record.candidateName || "Candidate").split(" ").map((part) => part[0]).join("").slice(0, 2)}</span>
      <div className="min-w-0 flex-1"><h2 className="mb-1 mt-0 truncate text-lg font-semibold text-[#3d453b]">{record.candidateName || "Candidate"}</h2><p className="m-0 text-sm text-[#747a70]">{record.projectName} · applied {new Date(record.appliedAt).toLocaleDateString()}</p></div>
      <StatusBadge status={record.applicationStatus.replaceAll("_", " ")} />
    </CardHeader>
    <CardContent className="space-y-4 px-5 pb-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#e8e6dd] bg-[#f6f5ef] p-3">
        <div><p className="m-0 text-xs font-mono uppercase tracking-wide text-muted-foreground">Evaluation summary</p>{record.latestEvaluation ? <p className="mb-0 mt-1 text-sm">{record.latestEvaluation.calculatedScore === null ? "Score not calculated" : `${record.latestEvaluation.calculatedScore} / 100`} · profile v{record.latestEvaluation.profileVersion} · {new Date(record.latestEvaluation.createdAt).toLocaleDateString()}</p> : <p className="mb-0 mt-1 text-sm text-muted-foreground">No completed evaluation</p>}</div>
        <span className="text-xs text-muted-foreground">Added {new Date(record.shortlistedAt).toLocaleDateString()}</span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3"><ShortlistAction applicationId={record.applicationId} initialShortlisted onChange={onChanged} /><Link className="inline-flex items-center gap-1.5 text-sm text-sage-deep underline" to={`/applications/${record.applicationId}`}><FileText size={15} /> Application & notes</Link></div>
      <form className="space-y-2" onSubmit={(event) => void addNote(event)}><label className="block text-xs font-mono uppercase tracking-wide text-muted-foreground" htmlFor={`shortlist-note-${record.applicationId}`}>Private manager note</label><div className="flex items-end gap-2"><textarea id={`shortlist-note-${record.applicationId}`} className="min-h-16 min-w-0 flex-1 rounded-lg border border-line bg-white p-2 text-sm" maxLength={20_000} onChange={(event) => setNote(event.target.value)} placeholder="Add context for the hiring team" value={note} /><Button disabled={saving || !note.trim()} size="sm" type="submit"><Plus size={14} /> Add note</Button></div>{noteMessage && <p className="m-0 text-xs text-muted-foreground" role="status">{noteMessage}</p>}</form>
    </CardContent>
  </Card>;
}
