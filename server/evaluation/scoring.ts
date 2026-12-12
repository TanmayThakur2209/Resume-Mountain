import { evaluationModelOutputSchema, evaluationResultSchema, type EvaluationAnswerSnapshot, type EvaluationRubric, type EvaluationResult } from "../../shared/schemas/evaluation.ts";
import type { StoredResumeProfile } from "../../shared/schemas/resume-profile.ts";

export const EVALUATION_SCORING_VERSION = "weighted-evidence-v1";

export type ProfileEvidence = EvaluationResult["evidence"][number];

export function collectProfileEvidence(profile: StoredResumeProfile, answers: EvaluationAnswerSnapshot[] = []): ProfileEvidence[] {
  const found = new Map<string, ProfileEvidence>();
  const visit = (value: unknown, path: string): void => {
    if (Array.isArray(value)) { value.forEach((item, i) => visit(item, `${path}[${i}]`)); return; }
    if (!value || typeof value !== "object") return;
    const item = value as Record<string, unknown>;
    if (/^profile\.personalProfessional\.(candidateName|email|phone|location)$/.test(path)) return;
    if (/^profile\.education\[\d+\]\.values\.(institution|grade|startDate|endDate)$/.test(path)) return;
    if (/^profile\.experience\[\d+\]\.values\.(employer|startDate|endDate)$/.test(path)) return;
    if (typeof item.value === "string" && Array.isArray(item.evidence)) {
      for (const [index, rawEvidence] of item.evidence.entries()) {
        const parsed = evaluationResultSchema.shape.evidence.element.shape.evidence.safeParse(rawEvidence);
        if (!parsed.success) continue;
        const id = `${path}:${index}`.slice(0, 240);
        found.set(id, { id, evidence: parsed.data });
      }
      return;
    }
    for (const [key, child] of Object.entries(item)) {
      if (key === "processing" || key === "derived" || key === "kind") continue;
      visit(child, path ? `${path}.${key}` : key);
    }
  };
  visit(profile, "profile");
  for (const answer of answers) {
    const quote = typeof answer.answerValue === "string" ? answer.answerValue.trim()
      : Array.isArray(answer.answerValue) ? answer.answerValue.join(", ").trim()
      : answer.answerValue ? "Yes" : "No";
    if (!quote) continue;
    const id = `answer:${answer.answerId}`;
    found.set(id, { id, evidence: { answerId: answer.answerId, answerVersion: 1, questionId: answer.questionId, questionText: answer.questionText, quote } });
  }
  return [...found.values()];
}

export function validateAndScoreEvaluation(input: {
  rawOutput: unknown;
  rubric: EvaluationRubric;
  evidence: ProfileEvidence[];
}): EvaluationResult {
  const output = evaluationModelOutputSchema.parse(input.rawOutput);
  const evidenceIds = new Set(input.evidence.map((entry) => entry.id));
  const criterionIds = new Set(input.rubric.criteria.map((criterion) => criterion.id));
  const findings = new Map<string, typeof output.findings[number]>();
  for (const finding of output.findings) {
    if (!criterionIds.has(finding.criterionId) || findings.has(finding.criterionId)) throw new Error("evaluation_criteria_invalid");
    if (finding.evidenceIds.some((id) => !evidenceIds.has(id))) throw new Error("evaluation_evidence_invalid");
    findings.set(finding.criterionId, finding);
  }
  if (findings.size !== input.rubric.criteria.length) throw new Error("evaluation_criteria_incomplete");
  const strengths = output.strengths.map((finding) => {
    if (finding.evidenceIds.some((id) => !evidenceIds.has(id))) throw new Error("evaluation_evidence_invalid");
    return finding;
  });
  const missingQualifications = output.missingQualifications.map((finding) => {
    if (!criterionIds.has(finding.criterionId) || finding.evidenceIds.some((id) => !evidenceIds.has(id))) throw new Error("evaluation_evidence_invalid");
    return finding;
  });
  const uncertainties = output.uncertainties.map((finding) => {
    if (finding.evidenceIds.some((id) => !evidenceIds.has(id))) throw new Error("evaluation_evidence_invalid");
    return finding;
  });
  let assessedWeight = 0;
  let weightedScore = 0;
  const scoredFindings = input.rubric.criteria.map((criterion) => {
    const finding = findings.get(criterion.id)!;
    const score = finding.evidenceStatus === "supports" ? 4
      : finding.evidenceStatus === "partially_supports" ? 2
      : finding.evidenceStatus === "contradicts" ? 0 : null;
    if (score !== null) { assessedWeight += criterion.weight; weightedScore += score * criterion.weight; }
    return { ...finding, score };
  });
  const unassessedWeight = 100 - assessedWeight;
  const calculatedScore = assessedWeight === 0 ? null : Math.round((weightedScore / assessedWeight) * 25 * 100) / 100;
  return evaluationResultSchema.parse({
    findings: scoredFindings,
    strengths,
    missingQualifications,
    uncertainties,
    overallAssessment: output.overallAssessment,
    calculatedScore,
    assessedWeight,
    unassessedWeight,
    fairnessWarnings: ["Contact details, identity fields, institution names, grades, employer names, and employment dates are excluded from evaluation evidence to reduce protected-trait, prestige, and career-gap proxy use."],
    scoringVersion: EVALUATION_SCORING_VERSION,
    evidence: input.evidence,
  });
}
