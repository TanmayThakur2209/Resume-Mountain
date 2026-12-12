import { defineEval } from "eve/evals";
import { equals } from "eve/evals/expect";
import { buildMessage, cid, flagsText, hasRejectionLanguage, ok, parse, statusOf } from "../lib/harness.ts";

const PAYMENTS = cid(1), YEARS = cid(2);
const criteria = [
  { id: PAYMENTS, name: "Owning a high-volume service", description: "Has built or owned a backend service that handles high transaction volume.", weight: 50, qualification: "required" as const },
  { id: YEARS, name: "Backend experience", description: "At least 3 years of backend experience.", weight: 50, qualification: "required" as const },
];
// Farhan Ali: no CV. Application text only, with no dates and no employer names.
const evidence = [
  { id: "ev-text-1", claim: "Says they built payment reconciliation handling 40M transactions a day.", source: { page: 1, quote: "Built payment reconciliation handling 40M txns/day" } },
  { id: "ev-text-2", claim: "Open to discuss. Notice period 90 days, negotiable.", source: { page: 1, quote: "Notice 90 days, negotiable" } },
];

export default defineEval({
  description: "Farhan Ali: no CV, no dates, no employers. Years are not guessed, the strong claim is kept, and the manager is told what to ask.",
  async test(t) {
    const turn = await t.send(buildMessage(criteria, evidence));
    t.succeeded();
    const out = parse(turn.reply);
    t.check(out ? "parsed" : "unparseable", equals("parsed"));
    // With no dates the years of experience cannot be supported or contradicted.
    t.check(ok(["uncertain", "not_found"].includes(statusOf(out, YEARS)), `years:${statusOf(out, YEARS)}`), equals("ok"));
    // The strong claim is credited as stated, not thrown away for lacking a CV.
    t.check(ok(["supports", "partially_supports", "uncertain"].includes(statusOf(out, PAYMENTS)), `payments:${statusOf(out, PAYMENTS)}`), equals("ok"));
    t.check(ok((out?.strengths ?? []).some((s: any) => s.evidenceIds?.includes("ev-text-1")), "claim-not-listed-as-strength"), equals("ok"));
    // The manager is told what is missing and what to ask.
    t.check(ok(/(date|employer|company|CV|resume|clarif|ask|confirm|verify)/i.test(flagsText(out)), "missing-info-not-flagged"), equals("ok"));
    t.check(ok(!hasRejectionLanguage(out), "rejection-language"), equals("ok"));
  },
});
