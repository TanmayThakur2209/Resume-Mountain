import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Activity, Check, CircleAlert, Clock3, Plus, RotateCw, Save, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shared/PageHeader";
import { recruitmentApi, type EvaluationBatchDetail, type EvaluationBatchSummary, type EvaluationRubric, type Project } from "@/lib/api/recruitment";
import { RunResultCard } from "../components/RunResultCard";

const emptyRubric: EvaluationRubric = { criteria: [], instructions: "" };

export function EvaluationsPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectId, setProjectId] = useState("");
  const [project, setProject] = useState<Project>();
  const [rubric, setRubric] = useState<EvaluationRubric>(emptyRubric);
  const [rubricVersion, setRubricVersion] = useState<number | null>(null);
  const [candidates, setCandidates] = useState<Array<{ applicationId: string; candidateName: string; status: string; profileVersion: number | null; appliedAt: string; ready: boolean }>>([]);
  const [batches, setBatches] = useState<EvaluationBatchSummary[]>([]);
  const [selectedApplications, setSelectedApplications] = useState<string[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState("");
  const [batch, setBatch] = useState<EvaluationBatchDetail>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    void recruitmentApi.projects().then((page) => {
      setProjects(page.items);
      setProjectId((current) => current || page.items[0]?.id || "");
    }).catch((e: unknown) => setError(e instanceof Error ? e.message : "Could not load recruitment projects."));
  }, []);

  const loadProject = useCallback(async (id: string) => {
    if (!id) return;
    setError("");
    try {
      const [detail, rubricResult, eligible, batchList] = await Promise.all([
        recruitmentApi.project(id), recruitmentApi.evaluationRubric(id), recruitmentApi.evaluationCandidates(id), recruitmentApi.evaluationBatches(id),
      ]);
      setProject(detail);
      setRubric(rubricResult.rubric ?? emptyRubric);
      setRubricVersion(rubricResult.version);
      setCandidates(eligible);
      setBatches(batchList);
      setSelectedApplications([]);
      if (selectedBatchId && !batchList.some((row) => row.id === selectedBatchId)) { setSelectedBatchId(""); setBatch(undefined); }
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load evaluation setup."); }
  }, [selectedBatchId]);

  useEffect(() => { void loadProject(projectId); }, [projectId, loadProject]);

  const loadBatch = useCallback(async (id: string) => {
    if (!id) return;
    try { setBatch(await recruitmentApi.evaluationBatch(id)); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not load evaluation batch."); }
  }, []);

  useEffect(() => {
    if (!selectedBatchId) { setBatch(undefined); return; }
    void loadBatch(selectedBatchId);
  }, [selectedBatchId, loadBatch]);

  useEffect(() => {
    if (!selectedBatchId || !batch || !["queued", "running"].includes(batch.status)) return;
    const timer = window.setInterval(() => { void loadBatch(selectedBatchId); void loadProject(projectId); }, 2500);
    return () => window.clearInterval(timer);
  }, [selectedBatchId, batch?.status, projectId, loadBatch, loadProject]);

  const totalWeight = useMemo(() => rubric.criteria.reduce((sum, criterion) => sum + Number(criterion.weight || 0), 0), [rubric.criteria]);
  const readyCount = candidates.filter((candidate) => candidate.ready).length;

  function updateCriterion(index: number, key: "name" | "description" | "weight" | "qualification", value: string) {
    setRubric((current) => ({ ...current, criteria: current.criteria.map((criterion, i) => i !== index ? criterion : { ...criterion, [key]: key === "weight" ? Number(value) : value }) }));
  }

  async function saveRubric() {
    if (!projectId) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const saved = await recruitmentApi.saveEvaluationRubric(projectId, rubric);
      setRubricVersion(saved.version); setNotice(`Rubric saved as version ${saved.version}. Existing evaluation batches keep their own snapshot.`);
      await loadProject(projectId);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save the evaluation rubric."); }
    finally { setBusy(false); }
  }

  async function startBatch() {
    if (!projectId || !selectedApplications.length) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const started = await recruitmentApi.startEvaluationBatch(projectId, selectedApplications, crypto.randomUUID());
      setSelectedBatchId(started.id); setNotice(`Evaluation batch ${started.reused ? "resumed" : "started"} for ${started.selectedCount} selected applications.`);
      await loadProject(projectId);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not start the evaluation batch."); }
    finally { setBusy(false); }
  }

  async function retryBatch() {
    if (!selectedBatchId) return;
    setBusy(true); setError("");
    try { await recruitmentApi.retryEvaluationBatch(selectedBatchId); await loadBatch(selectedBatchId); await loadProject(projectId); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not retry failed evaluations."); }
    finally { setBusy(false); }
  }

  return <>
    <PageHeader title="AI evaluation" description="Compare application evidence against a job-related rubric. Managers choose the applications and start each batch." />
    {error && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {notice && <p role="status" className="mb-4 rounded-xl border border-sage/30 bg-sage-pale p-3 text-sm text-sage-deep">{notice}</p>}
    {!projects.length ? <EmptyState title="No recruitment projects" description="Create a project before configuring an evaluation rubric." /> : <>
      <Card className="mb-5 rounded-2xl border-line bg-[#fbfaf6]"><CardContent className="grid gap-4 p-5 md:grid-cols-[minmax(220px,0.7fr)_minmax(0,1.3fr)] md:items-center">
        <label className="grid gap-1.5 text-sm font-medium">Recruitment project<select className="h-11 rounded-lg border border-line bg-white px-3" onChange={(event) => { setProjectId(event.target.value); setSelectedBatchId(""); }} value={projectId}>{projects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        {project && <div className="rounded-xl border border-dotted border-[#c8cbbc] bg-white p-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="m-0 text-xs font-mono uppercase tracking-wide text-muted-foreground">Job configuration · versioned</p><p className="mb-0 mt-1 font-medium">{project.configuration.jobTitle}</p></div><Link className="text-sm text-sage-deep underline" to={`/projects/${project.id}`}>Edit job details</Link></div><p className="mb-0 mt-2 line-clamp-3 text-sm text-muted-foreground">{project.configuration.jobDescription || "Add a job description in project settings before evaluation."}</p></div>}
      </CardContent></Card>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.08fr)_minmax(350px,0.92fr)]">
        <Card className="rounded-2xl border-line bg-[#fbfaf6]"><CardHeader><div className="flex items-start justify-between gap-3"><div><h2 className="m-0 text-lg font-semibold">Evaluation rubric</h2><p className="m-0 mt-1 text-sm text-muted-foreground">Weights total 100%. A saved rubric creates an immutable version.</p></div><span className="rounded-full bg-white px-3 py-1 text-xs font-mono">{rubricVersion ? `VERSION ${rubricVersion}` : "NOT SAVED"}</span></div></CardHeader><CardContent className="space-y-4">
          {rubric.criteria.map((criterion, index) => <div className="grid gap-2 rounded-xl border border-line bg-white p-3 sm:grid-cols-[minmax(120px,1fr)_90px_130px_auto]" key={criterion.id}>
            <div className="grid gap-2"><input aria-label={`Criterion ${index + 1} name`} className="h-10 rounded-md border border-line px-2 text-sm" onChange={(event) => updateCriterion(index, "name", event.target.value)} placeholder="Criterion name" value={criterion.name} /><textarea aria-label={`Criterion ${index + 1} description`} className="min-h-16 rounded-md border border-line p-2 text-sm sm:col-span-4" onChange={(event) => updateCriterion(index, "description", event.target.value)} placeholder="Job-related evidence to consider" value={criterion.description} /></div>
            <label className="grid content-start gap-1 text-xs text-muted-foreground">Weight<input aria-label={`Criterion ${index + 1} weight`} className="h-10 rounded-md border border-line px-2 text-sm text-foreground" max={100} min={1} onChange={(event) => updateCriterion(index, "weight", event.target.value)} type="number" value={criterion.weight} /></label>
            <label className="grid content-start gap-1 text-xs text-muted-foreground">Qualification<select aria-label={`Criterion ${index + 1} type`} className="h-10 rounded-md border border-line bg-white px-2 text-sm text-foreground" onChange={(event) => updateCriterion(index, "qualification", event.target.value)} value={criterion.qualification}><option value="required">Required</option><option value="preferred">Preferred</option></select></label>
            <Button aria-label={`Remove ${criterion.name || "criterion"}`} className="self-start" onClick={() => setRubric((current) => ({ ...current, criteria: current.criteria.filter((_, i) => i !== index) }))} size="sm" variant="ghost">Remove</Button>
          </div>)}
          <Button onClick={() => setRubric((current) => ({ ...current, criteria: [...current.criteria, { id: crypto.randomUUID(), name: "", description: "", weight: current.criteria.length ? 1 : 100, qualification: "required" }] }))} size="sm" variant="outline"><Plus size={15} /> Add criterion</Button>
          <label className="grid gap-1.5 text-sm font-medium">Evaluation instructions<textarea className="min-h-24 rounded-lg border border-line bg-white p-3 font-normal" maxLength={8000} onChange={(event) => setRubric((current) => ({ ...current, instructions: event.target.value }))} placeholder="Optional clarifications for consistent assessment. Keep instructions job-related." value={rubric.instructions} /></label>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3"><span className={`text-sm ${totalWeight === 100 ? "text-sage-deep" : "text-amber-800"}`}>Total weight: {totalWeight}% {totalWeight === 100 && <Check className="inline" size={15} />}</span><Button disabled={busy || !projectId || !rubric.criteria.length || totalWeight !== 100} onClick={() => void saveRubric()}><Save size={16} /> Save new rubric version</Button></div>
          <p className="m-0 text-xs text-muted-foreground">Protected traits, institution prestige and career gaps are rejected by the API. Model findings cite profile evidence; application code calculates scores.</p>
        </CardContent></Card>

        <Card className="rounded-2xl border-line bg-[#fbfaf6]"><CardHeader><div className="flex items-center justify-between gap-3"><div><h2 className="m-0 text-lg font-semibold">Select applications</h2><p className="m-0 mt-1 text-sm text-muted-foreground">Only applications with a profile snapshot can be selected.</p></div><span className="text-xs font-mono text-muted-foreground">{readyCount} READY</span></div></CardHeader><CardContent className="space-y-3">
          {!candidates.length ? <EmptyState title="No applications yet" description="Applications appear here when they belong to this project." /> : candidates.map((candidate) => <div className={`flex items-center gap-3 rounded-xl border p-3 ${candidate.ready ? "border-line bg-white" : "border-line/70 bg-[#f2f1ec] opacity-70"}`} key={candidate.applicationId}><label className={`flex min-w-0 flex-1 gap-3 ${candidate.ready ? "cursor-pointer" : "cursor-not-allowed"}`}><input aria-label={`Select ${candidate.candidateName} for evaluation`} checked={selectedApplications.includes(candidate.applicationId)} disabled={!candidate.ready} onChange={(event) => setSelectedApplications((current) => event.target.checked ? [...current, candidate.applicationId] : current.filter((id) => id !== candidate.applicationId))} type="checkbox" /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{candidate.candidateName}</span><span className="mt-1 block text-xs text-muted-foreground">{candidate.ready ? `Profile v${candidate.profileVersion} · ${candidate.status.replaceAll("_", " ")}` : "Resume profile is not ready"}</span></span></label><Link className="text-xs text-sage-deep underline" to={`/applications/${candidate.applicationId}`}>Open</Link></div>)}
          <Button className="w-full" disabled={busy || !rubricVersion || !selectedApplications.length} onClick={() => void startBatch()}><Sparkles size={16} /> Start evaluation for {selectedApplications.length} selected</Button>
          <p className="m-0 text-xs text-muted-foreground">Starting a batch is an explicit manager action. It snapshots this application selection, the latest job configuration, rubric and profile versions. No application status or communication is changed.</p>
        </CardContent></Card>
      </div>

      <section className="mt-8 space-y-5">
        <Card className="rounded-2xl border-line bg-[#fbfaf6]"><CardHeader><h2 className="m-0 text-lg font-semibold">Batch history</h2><p className="m-0 text-sm text-muted-foreground">Choose a batch to view its evaluation results below.</p></CardHeader><CardContent className="grid gap-2 sm:grid-cols-2 2xl:grid-cols-3">{batches.length ? batches.map((row) => <button className={`w-full rounded-xl border p-3 text-left ${row.id === selectedBatchId ? "border-sage bg-sage-pale" : "border-line bg-white"}`} key={row.id} onClick={() => setSelectedBatchId(row.id)}><span className="flex items-center justify-between gap-2"><span className="font-medium capitalize">{row.status.replaceAll("_", " ")}</span><span className="text-xs font-mono">{row.progress.completed}/{row.selectedCount}</span></span><span className="mt-1 block text-xs text-muted-foreground">Rubric v{row.rubricVersion} · {new Date(row.createdAt).toLocaleString()}</span></button>) : <p className="m-0 text-sm text-muted-foreground">No evaluation batches have been started for this project.</p>}</CardContent></Card>
        <Card className="rounded-2xl border-line bg-[#fbfaf6]"><CardHeader><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="m-0 text-lg font-semibold">Evaluation results</h2><p className="m-0 mt-1 text-sm text-muted-foreground">Evidence-grounded findings and transparent application-calculated scores.</p></div>{batch && batch.items.some((item) => ["failed", "retryable_failure"].includes(item.status) && ["ai_unavailable", "ai_failed", "processing_timeout", "unknown"].includes(item.errorCode ?? "")) && <Button disabled={busy} onClick={() => void retryBatch()} size="sm" variant="outline"><RotateCw size={15} /> Retry failed applications</Button>}</div></CardHeader><CardContent className="space-y-4">
          {!batch ? <EmptyState title="Select an evaluation batch" description="Choose a batch to inspect progress, failures and completed application runs." /> : <>
            <div className="flex flex-wrap gap-4 text-sm"><span className="inline-flex items-center gap-1"><Activity size={15} /> {batch.status.replaceAll("_", " ")}</span><span>{batch.progress.completed} completed</span><span>{batch.progress.failed} failed or retryable</span><span className="inline-flex items-center gap-1"><Clock3 size={15} /> {batch.items.length} selected</span></div>
            {batch.items.filter((item) => item.status === "retryable_failure" || item.status === "failed").map((item) => <div className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900" key={item.id}><CircleAlert className="mt-0.5 shrink-0" size={16} /><span><Link className="underline" to={`/applications/${item.applicationId}`}>Application details</Link> · {item.errorCode === "ai_unavailable" ? "Eve model access is unavailable. Verify provider billing/access, then retry this batch." : item.errorCode === "profile_missing" ? "A usable profile with supported evidence was not available." : "This evaluation did not complete. Review the application evidence and retry."}</span></div>)}
            {batch.runs.map((run) => <RunResultCard key={run.id} run={run} />)}
            {batch.items.length > 0 && !batch.runs.length && !batch.progress.failed && <p className="m-0 text-sm text-muted-foreground">Evaluation is queued. Results will appear here as completed items are persisted.</p>}
          </>}
        </CardContent></Card>
      </section>
    </>}
  </>;
}
