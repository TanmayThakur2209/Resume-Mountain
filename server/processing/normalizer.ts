import type { ExtractedPdfPage } from "./pdf-extractor.ts";

export interface NormalizedPage extends ExtractedPdfPage {
  normalizedText: string;
  extractionMethod: "pdf_text" | "ocr" | null;
  confidence: number | null;
  status: "digital_text" | "ocr_text" | "no_text" | "failed";
  errorCode: string | null;
  errorMessage: string | null;
}

export function normalizePageText(input: string): string {
  return input
    .normalize("NFKC")
    .replace(/^\uFEFF/, "")
    .replace(/\u0000/g, "")
    .replace(/[\u00ad\u200b\u200c\u200d]/g, "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[\t\f\v ]+/g, " ").trim())
    .filter((line, index, lines) => line.length > 0 || (index > 0 && lines[index - 1]?.length > 0))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function buildModelDocumentText(pages: Array<Pick<NormalizedPage, "pageNumber" | "normalizedText">>): string {
  return pages.map((page) => `--- PAGE ${page.pageNumber} ---\n${page.normalizedText}`).join("\n\n");
}

export function identifyRepeatedBoilerplate(pages: Array<Pick<NormalizedPage, "normalizedText">>): Set<string> {
  if (pages.length < 3) return new Set();
  const counts = new Map<string, number>();
  for (const page of pages) {
    const lines = page.normalizedText.split("\n").filter(Boolean);
    const candidates = new Set([lines[0], lines.at(-1)].filter((line): line is string => Boolean(line)));
    for (const line of candidates) {
      if (line.length > 120 || /[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|https?:\/\//i.test(line)) continue;
      if (/^(page\s+)?\d+(\s*(of|\/)\s*\d+)?$/i.test(line) || /^(confidential|curriculum vitae|resume)(\s+\d+)?$/i.test(line)) {
        counts.set(line.toLocaleLowerCase("en-US"), (counts.get(line.toLocaleLowerCase("en-US")) ?? 0) + 1);
      }
    }
  }
  const minimum = Math.max(3, Math.ceil(pages.length * 0.6));
  return new Set([...counts.entries()].filter(([, count]) => count >= minimum).map(([line]) => line));
}

export function removeKnownBoilerplate(text: string, boilerplate: Set<string>): string {
  if (boilerplate.size === 0) return text;
  return text.split("\n").filter((line) => !boilerplate.has(line.trim().toLocaleLowerCase("en-US"))).join("\n").trim();
}
