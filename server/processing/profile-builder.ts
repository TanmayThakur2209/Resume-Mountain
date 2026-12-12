import { randomUUID } from "node:crypto";
import type { ApplicationDocument } from "../db/schema/application-data.ts";
import type { ResumeProfileExtraction, StoredProfileEvidence, StoredResumeProfile } from "../../shared/schemas/resume-profile.ts";
import { storedResumeProfileSchema } from "../../shared/schemas/resume-profile.ts";
import { RESUME_PROMPT_VERSION } from "./eve-profile-extractor.ts";
import type { NormalizedPage } from "./normalizer.ts";
import { normalizePageText } from "./normalizer.ts";

type Claim = { value: string; evidence: Array<{ page: number; quote: string }> };
export function buildStoredProfile(input: { extracted: ResumeProfileExtraction | null; pages: NormalizedPage[]; document: Pick<ApplicationDocument, "id" | "sha256Checksum">; jobId: string; modelId: string | null; now?: Date }): StoredResumeProfile {
  const pages = new Map(input.pages.map((page) => [page.pageNumber, page]));
  const missing: Array<{ field: string; reason: string }> = input.extracted ? [...input.extracted.missingInformation] : [{ field: "profile", reason: "AI extraction was unavailable; only directly verifiable deterministic fields may be retained." }];
  const uncertainties: Array<{ field: string; detail: string; evidence: StoredProfileEvidence[] }> = [];
  const evidence = (claim: Claim | null | undefined): StoredProfileEvidence[] => {
    if (!claim) return [];
    const mapped: StoredProfileEvidence[] = [];
    for (const ref of claim.evidence) {
      const page = pages.get(ref.page);
      if (!page?.normalizedText) continue;
      const start = page.normalizedText.indexOf(ref.quote);
      if (start < 0) continue;
      mapped.push({ documentId: input.document.id, documentVersion: 1, page: ref.page, extractionMethod: page.extractionMethod!, confidence: page.confidence ?? undefined, quote: ref.quote, span: { start, end: start + ref.quote.length } });
    }
    return mapped;
  };
  for (const entry of input.extracted?.uncertainty ?? []) {
    const refs = evidence({ value: entry.detail, evidence: entry.evidence });
    if (refs.length) uncertainties.push({ field: entry.field, detail: entry.detail, evidence: refs });
  }
  const field = (claim: Claim | null | undefined, kind: "extracted_claim" | "deterministic_fact" = "extracted_claim") => {
    if (!claim) return null;
    const refs = evidence(claim);
    if (!refs.length) { missing.push({ field: "profile_field", reason: "The extracted claim did not match an exact source quote and was omitted." }); return null; }
    return { value: claim.value, kind, evidence: refs };
  };
  const item = (values: Record<string, Claim | null>, _path: string) => {
    const mapped: Record<string, unknown> = {};
    const refs: StoredProfileEvidence[] = [];
    for (const [key, claim] of Object.entries(values)) {
      const claimEvidence = evidence(claim);
      mapped[key] = claim && claimEvidence.length ? { value: claim.value, kind: "extracted_claim", evidence: claimEvidence } : null;
      if (claim && !claimEvidence.length) missing.push({ field: key, reason: "The extracted claim did not match an exact source quote and was omitted." });
      refs.push(...claimEvidence);
    }
    if (!refs.length) return null;
    return { values: mapped, kind: "extracted_claim" as const, evidence: refs, derived: {} };
  };
  const p = input.extracted;
  const fullText = input.pages.map((page) => page.normalizedText).join("\n");
  const deterministicClaim = (value: string | null): Claim | null => {
    if (!value) return null;
    const page = input.pages.find((candidate) => candidate.normalizedText.includes(value));
    return page ? { value, evidence: [{ page: page.pageNumber, quote: value }] } : null;
  };
  const emptyItemArray = (rows: Array<unknown>) => rows.map((row) => row).filter(Boolean) as ReturnType<typeof item>[];
  const mappedItems = (rows: Array<Record<string, Claim | null>>) => emptyItemArray(rows.map((row, index) => item(row, `item_${index + 1}`)));
  const profile = {
    schemaVersion: 2 as const,
    personalProfessional: p ? { ...Object.fromEntries(Object.entries(p.personalProfessional).map(([key, value]) => [key, field(value)])), email: field(p.personalProfessional.email ?? deterministicClaim(fullText.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] ?? null), p.personalProfessional.email ? "extracted_claim" : "deterministic_fact"), phone: field(p.personalProfessional.phone ?? deterministicClaim(fullText.match(/(?:\+?\d[\d ().-]{7,}\d)/)?.[0]?.trim() ?? null), p.personalProfessional.phone ? "extracted_claim" : "deterministic_fact") } : { candidateName: null, email: field(deterministicClaim(fullText.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] ?? null), "deterministic_fact"), phone: field(deterministicClaim(fullText.match(/(?:\+?\d[\d ().-]{7,}\d)/)?.[0]?.trim() ?? null), "deterministic_fact"), location: null, headline: null, summary: null },
    education: p ? mappedItems(p.education) : [],
    experience: p ? p.experience.map((role) => item({ employer: role.employer, jobTitle: role.jobTitle, startDate: role.startDate, endDate: role.endDate, ...Object.fromEntries(role.responsibilities.map((claim, i) => [`responsibility_${i + 1}`, claim])), ...Object.fromEntries(role.achievements.map((claim, i) => [`achievement_${i + 1}`, claim])), ...Object.fromEntries(role.technologies.map((claim, i) => [`technology_${i + 1}`, claim])) }, "experience")).filter(Boolean) : [],
    skills: p ? p.skills.map((skill) => item({ name: skill.name, proficiency: skill.proficiency }, "skill")).filter(Boolean) : [],
    projects: p ? p.projects.map((project) => item({ name: project.name, description: project.description, role: project.role, ...Object.fromEntries(project.technologies.map((claim, i) => [`technology_${i + 1}`, claim])), ...Object.fromEntries(project.contributions.map((claim, i) => [`contribution_${i + 1}`, claim])), ...Object.fromEntries(project.outcomes.map((claim, i) => [`outcome_${i + 1}`, claim])) }, "project")).filter(Boolean) : [],
    certifications: p ? mappedItems(p.certifications) : [],
    additional: p ? Object.fromEntries(Object.entries(p.additional).map(([key, rows]) => [key, rows.map((row) => item({ value: row }, key)).filter(Boolean)])) : { publications: [], awards: [], languages: [], relevantLinks: [] },
    uncertainty: uncertainties,
    missingInformation: missing,
    inferences: [],
    processing: { jobId: input.jobId || randomUUID(), pipelineVersion: "resume-pipeline-v1", modelId: input.modelId, promptVersion: RESUME_PROMPT_VERSION, createdAt: (input.now ?? new Date()).toISOString() },
  };
  return storedResumeProfileSchema.parse(profile);
}

export function extractDeterministicEmail(text: string): string | null {
  const match = normalizePageText(text).match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  return match?.[0] ?? null;
}
