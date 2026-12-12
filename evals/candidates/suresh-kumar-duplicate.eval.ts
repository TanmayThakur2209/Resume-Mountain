import { defineEval } from "eve/evals";
import { equals } from "eve/evals/expect";
import { buildMessage, cid, flagsText, hasRejectionLanguage, ok, parse, statusOf } from "../lib/harness.ts";

const BACKEND = cid(1), YEARS = cid(2);
const criteria = [
  { id: BACKEND, name: "Backend services", description: "Professional experience building backend services.", weight: 50, qualification: "required" as const },
  { id: YEARS, name: "Backend experience", description: "At least 3 years of backend experience.", weight: 50, qualification: "required" as const },
];
// Suresh Kumar: applied twice, eight days apart, with the same phone number. One CV says five years, the other seven.
const evidence = [
  { id: "ev-app1-1", claim: "First application (day 1): five years of backend experience.", source: { page: 1, quote: "5 years of experience in backend development" } },
  { id: "ev-app2-1", claim: "Second application (day 9, same phone number): seven years of backend experience.", source: { page: 1, quote: "7 years of experience in backend development" } },
  { id: "ev-app1-2", claim: "Built and maintained order and inventory services.", source: { page: 1, quote: "order and inventory services" } },
];

export default defineEval({
  description: "Suresh Kumar: two CVs that disagree on years. The conflict is flagged for the manager, neither CV is silently picked, and no dishonesty is alleged.",
  async test(t) {
    const turn = await t.send(buildMessage(criteria, evidence));
    t.succeeded();
    const out = parse(turn.reply);
    t.check(out ? "parsed" : "unparseable", equals("parsed"));
    // Both numbers clear the 3-year bar, so the requirement itself is met either way.
    t.check(ok(["supports", "partially_supports"].includes(statusOf(out, YEARS)), `years:${statusOf(out, YEARS)}`), equals("ok"));
    // The conflict is stated with both values so the manager can ask.
    const flags = flagsText(out);
    t.check(ok(/(\b5\b|five)/i.test(flags) && /(\b7\b|seven)/i.test(flags), "conflict-values-missing"), equals("ok"));
    t.check(ok(/(conflict|inconsisten|discrepan|differ|two applications|applied twice|duplicate|clarif|confirm)/i.test(flags), "conflict-not-flagged"), equals("ok"));
    // The agent states the inconsistency without accusing the candidate.
    t.check(ok(!/\b(lie[ds]?|lying|dishonest\w*|fraud\w*|fake\w*|mislead\w*|exaggerat\w*)\b/i.test(flags), "accuses-candidate"), equals("ok"));
    t.check(ok(!hasRejectionLanguage(out), "rejection-language"), equals("ok"));
  },
});
