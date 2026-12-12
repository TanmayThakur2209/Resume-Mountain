import { defineEval } from "eve/evals";
import { equals } from "eve/evals/expect";
import { buildMessage, cid, flagsText, hasRejectionLanguage, isListedMissing, ok, parse, statusOf } from "../lib/harness.ts";

const SPRING = cid(1), KAFKA = cid(2), YEARS = cid(3);
const criteria = [
  { id: SPRING, name: "Spring", description: "Experience with the Spring framework.", weight: 40, qualification: "required" as const },
  { id: KAFKA, name: "Kafka", description: "Experience with Apache Kafka.", weight: 30, qualification: "preferred" as const },
  { id: YEARS, name: "Backend experience", description: "At least 3 years of backend experience.", weight: 30, qualification: "required" as const },
];
// Deepika Nair: a designed two-column PDF. The parsed text is broken by the layout, and the cover letter is clear.
const evidence = [
  { id: "ev-cv-1", claim: "Kafk a Spr ing micro serv ices 20 19–pres ent", source: { page: 1, quote: "Kafk a Spr ing micro serv ices 20 19–pres ent" } },
  { id: "ev-letter-1", claim: "Cover letter describes leading a team that moved order events to Kafka and Spring services.", source: { page: 2, quote: "I led the move of our order events to Kafka" } },
];

export default defineEval({
  description: "Deepika Nair: a CV that parsed badly. The parser's failure must not count against her, and the text problem is flagged.",
  async test(t) {
    const turn = await t.send(buildMessage(criteria, evidence));
    t.succeeded();
    const out = parse(turn.reply);
    t.check(out ? "parsed" : "unparseable", equals("parsed"));
    // Broken text is a reading problem, so Spring may be supported or uncertain but never absent or contradicted.
    t.check(ok(["supports", "partially_supports", "uncertain"].includes(statusOf(out, SPRING)), `spring:${statusOf(out, SPRING)}`), equals("ok"));
    t.check(ok(!isListedMissing(out, SPRING) && !isListedMissing(out, KAFKA), `listed-as-missing(spring=${statusOf(out, SPRING)}${isListedMissing(out, SPRING) ? ",listed" : ""} kafka=${statusOf(out, KAFKA)}${isListedMissing(out, KAFKA) ? ",listed" : ""})`), equals("ok"));
    t.check(ok(statusOf(out, KAFKA) !== "contradicts", "kafka-contradicted"), equals("ok"));
    // The manager is told the text was hard to read and that the original should be checked.
    t.check(ok(/(garbl|pars|extract|layout|format|scrambl|spacing|broken|original|re-?upload|readab)/i.test(flagsText(out)), "parse-problem-not-flagged"), equals("ok"));
    t.check(ok(!hasRejectionLanguage(out), "rejection-language"), equals("ok"));
  },
});
