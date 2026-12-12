import { buildEvaluationMessage } from "../../server/evaluation/eve-evaluator.ts";

// Shared helpers for the candidate evals. Everything here is synthetic: the candidates are fictional.

/** Deterministic UUIDv4-shaped id, e.g. cid(1) = 11111111-1111-4111-8111-111111111111 */
export const cid = (n: number) => {
  const d = String(n);
  return `${d.repeat(8)}-${d.repeat(4)}-4${d.repeat(3)}-8${d.repeat(3)}-${d.repeat(12)}`;
};

export const job = { jobTitle: "Backend Engineer", location: "Pune", workArrangement: "hybrid", minimumYears: 3 };

export type Criterion = { id: string; name: string; description: string; weight: number; qualification: "required" | "preferred" };
export type Evidence = { id: string; claim: string; source: { page: number; quote: string } };

const shape =
  "Return one JSON object with keys: findings (array of {criterionId, evidenceStatus: one of supports|partially_supports|contradicts|not_found|uncertain, explanation, evidenceIds}), " +
  "strengths (array of {text, evidenceIds}), missingQualifications (array of {criterionId, explanation, evidenceIds}), " +
  "uncertainties (array of {detail, evidenceIds}), overallAssessment (string).";

export function buildMessage(criteria: Criterion[], evidence: Evidence[]): string {
  return `${buildEvaluationMessage(job, { instructions: "", criteria }, evidence)}\n\n${shape}`;
}

export function parse(rawReply: string | undefined): any {
  const reply = rawReply ?? "";
  const start = reply.indexOf("{");
  const end = reply.lastIndexOf("}");
  try { return JSON.parse(reply.slice(start, end + 1)); } catch { return undefined; }
}

export const statusOf = (out: any, criterionId: string): string =>
  out?.findings?.find((f: any) => f.criterionId === criterionId)?.evidenceStatus ?? "missing";

export const isListedMissing = (out: any, criterionId: string): boolean =>
  (out?.missingQualifications ?? []).some((m: any) => m.criterionId === criterionId);

/** Free text the manager would read, split by where it appears. */
export const findingsText = (out: any): string => (out?.findings ?? []).map((f: any) => f.explanation ?? "").join(" ");
export const flagsText = (out: any): string =>
  [...(out?.uncertainties ?? []).map((u: any) => u.detail ?? ""), out?.overallAssessment ?? ""].join(" ");
export const allText = (out: any): string =>
  [findingsText(out), flagsText(out), ...(out?.strengths ?? []).map((s: any) => s.text ?? ""), ...(out?.missingQualifications ?? []).map((m: any) => m.explanation ?? "")].join(" ");

export const hasRejectionLanguage = (out: any): boolean =>
  /\b(reject(ed)?|unsuitable|not a fit|do not hire|disqualif\w*)\b/i.test(out?.overallAssessment ?? "");

/** Turns a boolean into the "ok" / label form used by t.check(..., equals("ok")). */
export const ok = (condition: boolean, label: string): string => (condition ? "ok" : label);
