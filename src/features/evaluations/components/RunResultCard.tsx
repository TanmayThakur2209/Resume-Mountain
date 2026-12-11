import { Link } from "react-router-dom";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import type { EvaluationBatchDetail } from "@/lib/api/recruitment";
import { ShortlistAction } from "@/features/shortlist/components/ShortlistAction";

export type EvaluationRunView = EvaluationBatchDetail["runs"][number];

const statusLabel: Record<string, string> = {
  supports: "Supported by evidence", partially_supports: "Partially supported", contradicts: "Conflicting evidence", not_found: "No supporting information found", uncertain: "Uncertain",
};

export function RunResultCard({ run, showApplicationLink = true, showShortlistAction = true }: { run: EvaluationRunView; showApplicationLink?: boolean; showShortlistAction?: boolean }) {
  const criteria = run.rubricSnapshot.criteria ?? [];
  const evidenceById = new Map(run.result.evidence.map((item) => [item.id, item.evidence]));
  return <Card className="rounded-xl border-line bg-white"><CardHeader><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="m-0 text-base font-semibold">Evaluation run</h3><p className="m-0 mt-1 text-xs text-muted-foreground">Profile v{run.profileVersion} · {new Date(run.createdAt).toLocaleString()}{run.previousRunId ? " · Re-evaluation linked to prior run" : ""}</p></div>{showApplicationLink && <Link className="text-sm text-sage-deep underline" to={`/applications/${run.applicationId}`}>Open application</Link>}</div>{showShortlistAction && <ShortlistAction applicationId={run.applicationId} />}</CardHeader><CardContent className="space-y-4">
    <div className="rounded-lg bg-[#f5f5ef] p-3"><p className="m-0 text-xs font-mono uppercase tracking-wide text-muted-foreground">Deterministic weighted score</p><p className="mb-0 mt-1 text-2xl font-semibold">{run.result.calculatedScore === null ? "Not calculated" : `${run.result.calculatedScore} / 100`}</p><p className="mb-0 mt-1 text-xs text-muted-foreground">{run.result.assessedWeight}% criterion weight assessed · {run.result.unassessedWeight}% unassessed. Missing evidence is excluded from the score denominator.</p></div>
    <p className="m-0 text-sm leading-6">{run.result.overallAssessment}</p>
    {run.result.fairnessWarnings.map((warning, index) => <p className="m-0 rounded-lg border border-[#d8d8c8] bg-[#f8f7f0] p-3 text-xs text-muted-foreground" key={index}>Fairness check: {warning}</p>)}
    <div className="space-y-3">{run.result.findings.map((finding) => {
      const criterion = criteria.find((item) => item.id === finding.criterionId);
      return <div className="rounded-lg border border-line p-3" key={finding.criterionId}><div className="flex flex-wrap items-start justify-between gap-2"><div><p className="m-0 font-medium">{criterion?.name ?? "Criterion"} <span className="text-xs font-normal text-muted-foreground">({criterion?.qualification ?? ""}, {criterion?.weight ?? 0}%)</span></p><p className="mb-0 mt-1 text-xs text-muted-foreground">{statusLabel[finding.evidenceStatus] ?? finding.evidenceStatus} · deterministic score {finding.score === null ? "unassessed" : `${finding.score}/4`}</p></div></div><p className="mb-0 mt-2 text-sm">{finding.explanation}</p>{finding.evidenceIds.map((id) => { const source = evidenceById.get(id); if (!source) return null; return <blockquote className="mb-0 mt-2 border-l-2 border-sage pl-3 text-xs text-muted-foreground" key={id}>“{source.quote}”{source.page ? ` · page ${source.page}` : ""}{source.extractionMethod ? ` · ${source.extractionMethod === "pdf_text" ? "PDF text" : "OCR"}` : ""}</blockquote>; })}</div>;
    })}</div>
    {run.result.strengths.length > 0 && <div><h4 className="mb-1 mt-0 text-sm font-semibold">Evidence-backed strengths</h4><ul className="my-0 space-y-2 pl-5 text-sm">{run.result.strengths.map((finding, index) => <li key={`${index}-${finding.text}`}>{finding.text}{finding.evidenceIds.map((id) => evidenceById.get(id)?.quote).filter(Boolean).map((quote, i) => <blockquote className="my-1 border-l-2 border-sage pl-3 text-xs text-muted-foreground" key={`${i}-${quote}`}>“{quote}”</blockquote>)}</li>)}</ul></div>}
    {run.result.missingQualifications.length > 0 && <div><h4 className="mb-1 mt-0 text-sm font-semibold">Qualifications needing human review</h4><ul className="my-0 space-y-1 pl-5 text-sm">{run.result.missingQualifications.map((finding, index) => <li key={`${index}-${finding.criterionId}`}>{finding.explanation}{finding.evidenceIds.map((id) => evidenceById.get(id)?.quote).filter(Boolean).map((quote, i) => <blockquote className="my-1 border-l-2 border-sage pl-3 text-xs text-muted-foreground" key={`${i}-${quote}`}>“{quote}”</blockquote>)}</li>)}</ul><p className="mb-0 mt-2 text-xs text-muted-foreground">Not found in the available profile does not establish that the candidate lacks the qualification.</p></div>}
    {run.result.uncertainties.length > 0 && <div><h4 className="mb-1 mt-0 text-sm font-semibold">Uncertainties</h4><ul className="my-0 space-y-1 pl-5 text-sm">{run.result.uncertainties.map((finding, index) => <li key={`${index}-${finding.detail}`}>{finding.detail}</li>)}</ul></div>}
  </CardContent></Card>;
}
