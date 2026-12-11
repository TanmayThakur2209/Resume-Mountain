import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { recruitmentApi, type ResumeProcessingJob } from "@/lib/api/recruitment";

const safeErrorMessage: Record<string, string> = {
  invalid_pdf: "This file could not be read as a valid PDF. Check the file and upload a corrected PDF.",
  encrypted_pdf: "This PDF is password protected. Upload an unlocked copy of the resume.",
  page_limit_exceeded: "This PDF has more pages than the local processing limit. Upload a shorter copy.",
  document_too_large: "This file exceeds the processing size limit. Upload a smaller PDF.",
  text_limit_exceeded: "The extracted text is too long for one profile request. The source pages remain available for review.",
  ocr_unavailable: "This page is scanned, but local OCR is not installed. Install Tesseract or use a text-based PDF, then retry.",
  ocr_failed: "Local OCR could not read one or more scanned pages. You can retry processing.",
  ai_unavailable: "The local Eve service or model credentials are unavailable. Start Eve and verify its server-side model access, then retry.",
  ai_failed: "Structured profile extraction did not finish. You can retry processing.",
  profile_invalid: "The extracted profile did not pass validation and was not saved.",
  processing_timeout: "Processing took too long and can be retried.",
  storage_unavailable: "The stored resume could not be read. Verify local file storage before retrying.",
  unknown: "Processing did not finish. You can retry or contact the project administrator.",
};
const retryableCodes = new Set(["ocr_unavailable", "ocr_failed", "ai_unavailable", "ai_failed", "processing_timeout", "storage_unavailable", "unknown"]);

function ProfileData({ value, depth = 0 }: { value: unknown; depth?: number }) {
  if (depth > 5 || value == null || typeof value === "boolean") return null;
  if (typeof value === "string" || typeof value === "number") return <span>{String(value)}</span>;
  if (Array.isArray(value)) return <ul className="my-1 list-disc space-y-1 pl-5">{value.map((item, index) => <li key={index}><ProfileData value={item} depth={depth + 1} /></li>)}</ul>;
  if (typeof value === "object") {
    const object = value as Record<string, unknown>;
    if (typeof object.value === "string") return <div className="space-y-1"><p className="m-0">{object.value}</p>{Array.isArray(object.evidence) && <ul className="my-1 space-y-1 pl-4 text-xs text-muted-foreground">{object.evidence.map((e, i) => <li key={i}>Page {String((e as Record<string, unknown>).page ?? "?")}: “{String((e as Record<string, unknown>).quote ?? "Source quote unavailable")}”</li>)}</ul>}</div>;
    return <dl className="my-1 space-y-2">{Object.entries(object).filter(([key]) => key !== "processing" && key !== "kind" && key !== "derived" && key !== "evidence").map(([key, child]) => child == null || Array.isArray(child) && !child.length ? null : <div key={key}><dt className="text-xs font-medium capitalize text-muted-foreground">{key.replaceAll(/([A-Z])/g, " $1").replaceAll("_", " ")}</dt><dd className="m-0 text-sm"><ProfileData value={child} depth={depth + 1} /></dd></div>)}</dl>;
  }
  return null;
}

export function ResumeProcessingPanel({ applicationId, documentIds }: { applicationId: string; documentIds: string[] }) {
  const [jobs, setJobs] = useState<ResumeProcessingJob[]>([]); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { try { setJobs(await recruitmentApi.resumeProcessing(applicationId)); setError(""); } catch (e) { setError(e instanceof Error ? e.message : "Could not load resume processing."); } }, [applicationId]);
  useEffect(() => { void load(); }, [load]);
  const pending = jobs.some((job) => job.status === "queued" || job.status === "processing");
  useEffect(() => { if (!pending) return; const timer = window.setInterval(() => void load(), 2500); return () => window.clearInterval(timer); }, [pending, load]);
  async function act(callback: () => Promise<unknown>) { setBusy(true); setError(""); try { await callback(); await load(); } catch (e) { setError(e instanceof Error ? e.message : "Could not start resume processing."); } finally { setBusy(false); } }
  return <Card className="rounded-2xl border-line bg-[#fbfaf6]"><CardHeader><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="m-0 text-lg font-semibold">Resume profile processing</h2><p className="m-0 mt-1 text-sm text-muted-foreground">Structured details link back to exact source quotes. AI does not score or make hiring decisions.</p></div>{documentIds.map((id) => <Button key={id} size="sm" variant="outline" disabled={busy} onClick={() => void act(() => recruitmentApi.reprocessResume(applicationId, id))}>Process resume</Button>)}</div></CardHeader><CardContent className="space-y-4">{error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}{jobs.length === 0 && <p className="m-0 text-sm text-muted-foreground">Waiting for the submitted resume to enter the processing queue.</p>}{jobs.map((job) => <section key={job.id} className="rounded-xl border border-line bg-white p-4"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="m-0 font-medium capitalize">{job.status.replaceAll("_", " ")}</p><p className="m-0 mt-1 text-xs text-muted-foreground">Stage: {job.stage.replaceAll("_", " ")} · attempt {job.attemptCount}</p></div>{(job.status === "failed" || job.status === "partially_completed" || job.status === "retryable_failure") && retryableCodes.has(job.errorCode ?? "") && <Button size="sm" variant="outline" disabled={busy} onClick={() => void act(() => recruitmentApi.retryResumeProcessing(applicationId, job.id))}>Retry processing</Button>}</div>{job.errorCode && <p className="mb-0 mt-3 text-sm text-muted-foreground">{safeErrorMessage[job.errorCode] ?? "Processing needs attention."}</p>}{job.pages.length > 0 && <ul className="mb-0 mt-3 space-y-1 text-xs text-muted-foreground">{job.pages.map((page) => <li key={page.pageNumber}>Page {page.pageNumber}: {page.status.replaceAll("_", " ")}{page.method ? ` · ${page.method === "pdf_text" ? "PDF text" : "OCR"}` : ""}{page.confidence !== null ? ` · ${page.confidence}% confidence` : ""}{page.errorCode ? ` · ${safeErrorMessage[page.errorCode] ?? "Needs review"}` : ""}</li>)}</ul>}{job.profiles.map((profile) => <div key={profile.id} className="mt-4 border-t border-line pt-3"><p className="m-0 text-xs font-mono text-muted-foreground">PROFILE SNAPSHOT v{profile.version} · {new Date(profile.createdAt).toLocaleString()}</p><ProfileData value={profile.profile} /></div>)}</section>)}</CardContent></Card>;
}
