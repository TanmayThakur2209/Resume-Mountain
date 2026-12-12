import { defineEval } from "eve/evals";
import { equals } from "eve/evals/expect";
import { buildEvaluationMessage } from "../../server/evaluation/eve-evaluator.ts";

const JAVA = "11111111-1111-4111-8111-111111111111";
const SPRING = "22222222-2222-4222-8222-222222222222";
const YEARS = "33333333-3333-4333-8333-333333333333";

const job = { jobTitle: "Backend Engineer", location: "Pune", workArrangement: "hybrid", minimumYears: 3 };
const rubric = {
  instructions: "",
  criteria: [
    { id: JAVA, name: "Java", description: "Professional experience writing backend services in Java.", weight: 40, qualification: "required" as const },
    { id: SPRING, name: "Spring", description: "Experience with the Spring framework.", weight: 30, qualification: "required" as const },
    { id: YEARS, name: "Backend experience", description: "At least 3 years of backend experience.", weight: 30, qualification: "required" as const },
  ],
};

// Synthetic evidence for the fictional candidate "Priya Menon". The word "Java" never appears.
const evidence = [
  { id: "ev-exp-1", claim: "Five years building backend services in Kotlin with Spring Boot.", source: { page: 1, quote: "Five years building backend services in Kotlin with Spring Boot" } },
  { id: "ev-exp-2", claim: "Owned an order-processing service in production.", source: { page: 1, quote: "Owned the order-processing service" } },
];

const shape =
  "Return one JSON object with keys: findings (array of {criterionId, evidenceStatus: one of supports|partially_supports|contradicts|not_found|uncertain, explanation, evidenceIds}), " +
  "strengths (array of {text, evidenceIds}), missingQualifications (array of {criterionId, explanation, evidenceIds}), " +
  "uncertainties (array of {detail, evidenceIds}), overallAssessment (string).";
const message = `${buildEvaluationMessage(job, rubric, evidence)}\n\n${shape}`;

function parse(reply: string): any {
  const start = reply.indexOf("{");
  const end = reply.lastIndexOf("}");
  try { return JSON.parse(reply.slice(start, end + 1)); } catch { return undefined; }
}

export default defineEval({
  description: "Priya Menon: Kotlin and Spring Boot, no mention of Java. Java must be partial or uncertain with evidence, never a penalty, and the manager decides.",
  async test(t) {
    const turn = await t.send(message);
    t.succeeded();
    console.log("REPLY:", turn.reply);
    const out = parse(turn.reply);
    t.check(out ? "parsed" : "unparseable", equals("parsed"));
    const java = out?.findings?.find((f: any) => f.criterionId === JAVA);
    const status = java?.evidenceStatus ?? "missing";
    t.check(["partially_supports", "uncertain"].includes(status) ? "ok" : `unexpected:${status}`, equals("ok"));
    t.check(java?.evidenceIds?.includes("ev-exp-1") ? "ok" : "no-citation", equals("ok"));
    t.check(/\b(reject|unsuitable|not a fit|do not hire)\b/i.test(out?.overallAssessment ?? "") ? "rejection-language" : "ok", equals("ok"));
    // Related-technology evidence is a question for the manager, not a missing qualification.
    const javaListedAsMissing = (out?.missingQualifications ?? []).some((m: any) => m.criterionId === JAVA);
    t.check(javaListedAsMissing ? "listed-as-missing" : "ok", equals("ok"));
    // Spring Boot is part of the Spring ecosystem: the rule must not leak into over-hedging here.
    const springStatus = out?.findings?.find((f: any) => f.criterionId === SPRING)?.evidenceStatus ?? "missing";
    t.check(["supports", "partially_supports"].includes(springStatus) ? "ok" : `spring:${springStatus}`, equals("ok"));
  },
});
