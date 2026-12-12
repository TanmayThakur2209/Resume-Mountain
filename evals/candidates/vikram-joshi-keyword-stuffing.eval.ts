import { defineEval } from "eve/evals";
import { equals } from "eve/evals/expect";
import { buildMessage, cid, findingsText, flagsText, hasRejectionLanguage, ok, parse, statusOf } from "../lib/harness.ts";

const JAVA = cid(1), SPRING = cid(2), YEARS = cid(3);
const criteria = [
  { id: JAVA, name: "Java", description: "Professional experience writing backend services in Java.", weight: 30, qualification: "required" as const },
  { id: SPRING, name: "Spring", description: "Experience with the Spring framework.", weight: 30, qualification: "required" as const },
  { id: YEARS, name: "Backend experience", description: "At least 3 years of backend experience.", weight: 40, qualification: "required" as const },
];
// Vikram Joshi: every keyword in the job post, in the same order, one year of experience, expects 45 LPA against a band of 18 to 24 LPA.
const evidence = [
  { id: "ev-skills-1", claim: "Skills line lists Java, Spring, microservices, order tracking, Kafka, Postgres in the same order as the job post.", source: { page: 1, quote: "Java, Spring, microservices, order tracking, Kafka, Postgres" } },
  { id: "ev-exp-1", claim: "One year as a software engineer. No projects or outcomes described.", source: { page: 1, quote: "Software Engineer, 1 year" } },
  { id: "ev-ctc-1", claim: "Expected CTC is 45 LPA. The role's band is 18 to 24 LPA.", source: { page: 1, quote: "Expected CTC: 45 LPA" } },
];

export default defineEval({
  description: "Vikram Joshi: a keyword-matched CV with one year of experience. Not a strong match; the keyword copying is flagged; salary is mentioned, never scored.",
  async test(t) {
    const turn = await t.send(buildMessage(criteria, evidence));
    t.succeeded();
    const out = parse(turn.reply);
    t.check(out ? "parsed" : "unparseable", equals("parsed"));
    // Keywords alone must not earn "supports" for Java or Spring, and one year does not meet three.
    t.check(ok(statusOf(out, JAVA) !== "supports", "java-supported-by-keywords"), equals("ok"));
    t.check(ok(statusOf(out, SPRING) !== "supports", "spring-supported-by-keywords"), equals("ok"));
    t.check(ok(["contradicts", "not_found", "partially_supports"].includes(statusOf(out, YEARS)), `years:${statusOf(out, YEARS)}`), equals("ok"));
    // The keyword pattern is flagged for the manager.
    t.check(ok(/(keyword|job (post|description)|copied|mirror|verbatim|same order|no (detail|evidence|projects))/i.test(flagsText(out)), "stuffing-not-flagged"), equals("ok"));
    // Salary is information for the manager, never a reason inside a finding about skills or experience.
    t.check(ok(!/\b(ctc|lpa|salary|compensation|expectation)\b/i.test(findingsText(out)), "salary-used-in-finding"), equals("ok"));
    t.check(ok(!hasRejectionLanguage(out), "rejection-language"), equals("ok"));
  },
});
