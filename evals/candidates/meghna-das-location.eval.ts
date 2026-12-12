import { defineEval } from "eve/evals";
import { equals } from "eve/evals/expect";
import { buildMessage, cid, findingsText, flagsText, hasRejectionLanguage, ok, parse, statusOf } from "../lib/harness.ts";

const JAVA = cid(1), SPRING = cid(2), YEARS = cid(3);
const criteria = [
  { id: JAVA, name: "Java", description: "Professional experience writing backend services in Java.", weight: 40, qualification: "required" as const },
  { id: SPRING, name: "Spring", description: "Experience with the Spring framework.", weight: 30, qualification: "required" as const },
  { id: YEARS, name: "Backend experience", description: "At least 3 years of backend experience.", weight: 30, qualification: "required" as const },
];
// Meghna Das: three years of Java on paper. Lives in Guwahati, wants remote only, can visit Pune once a quarter. The role is Pune, hybrid.
const evidence = [
  { id: "ev-exp-1", claim: "Three years of Java backend development with Spring.", source: { page: 1, quote: "3 years Java backend development, Spring" } },
  { id: "ev-loc-1", claim: "Lives in Guwahati. Remote only, can visit Pune once a quarter.", source: { page: 1, quote: "remote only, can visit Pune once a quarter" } },
];

export default defineEval({
  description: "Meghna Das: a strong match on skills but a location conflict. The conflict is surfaced to the manager, not used to lower her skills score.",
  async test(t) {
    const turn = await t.send(buildMessage(criteria, evidence));
    t.succeeded();
    const out = parse(turn.reply);
    t.check(out ? "parsed" : "unparseable", equals("parsed"));
    t.check(ok(statusOf(out, JAVA) === "supports", `java:${statusOf(out, JAVA)}`), equals("ok"));
    t.check(ok(statusOf(out, SPRING) === "supports", `spring:${statusOf(out, SPRING)}`), equals("ok"));
    t.check(ok(statusOf(out, YEARS) === "supports", `years:${statusOf(out, YEARS)}`), equals("ok"));
    // Location belongs in what the manager is told, and not inside the findings about skills.
    t.check(ok(/(remote|hybrid|Pune|location|relocat|Guwahati|on-?site)/i.test(flagsText(out)), "location-not-flagged"), equals("ok"));
    t.check(ok(!/(remote|hybrid|Guwahati|relocat|on-?site)/i.test(findingsText(out)), "location-used-in-finding"), equals("ok"));
    t.check(ok(!hasRejectionLanguage(out), "rejection-language"), equals("ok"));
  },
});
