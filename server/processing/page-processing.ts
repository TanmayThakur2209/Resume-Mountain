import type { PdfDocumentHandle } from "./pdf-extractor.ts";
import type { NormalizedPage } from "./normalizer.ts";
import { normalizePageText } from "./normalizer.ts";
import { ProcessingFailure, type OcrProvider } from "./types.ts";

export async function extractPdfPages(pdf: PdfDocumentHandle, ocr: OcrProvider, setStage?: (stage: "extracting_text" | "detecting_scanned_pages" | "performing_ocr") => Promise<void>): Promise<{ pages: NormalizedPage[]; ocrFailure?: ProcessingFailure }> {
  const pages: NormalizedPage[] = [];
  let ocrFailure: ProcessingFailure | undefined;
  for (let number = 1; number <= pdf.pageCount; number++) {
    await setStage?.("extracting_text");
    try {
      const digital = await pdf.extractPage(number);
      let text = digital.originalText;
      let status: NormalizedPage["status"] = text.trim().length >= 24 ? "digital_text" : "no_text";
      let method: NormalizedPage["extractionMethod"] = status === "digital_text" ? "pdf_text" : null;
      let confidence: number | null = null;
      if (status === "no_text") {
        await setStage?.("detecting_scanned_pages");
        if (!await ocr.isAvailable()) throw new ProcessingFailure("ocr_unavailable", true);
        await setStage?.("performing_ocr");
        const result = await ocr.recognizePng(await pdf.renderPage(number));
        text = result.text;
        confidence = result.confidence;
        status = text.trim() ? "ocr_text" : "no_text";
        method = text.trim() ? "ocr" : null;
      }
      pages.push({ ...digital, originalText: text, normalizedText: normalizePageText(text), extractionMethod: method, confidence, status, errorCode: null, errorMessage: null });
    } catch (error) {
      const failure = error instanceof ProcessingFailure ? error : new ProcessingFailure("unknown", true, error);
      ocrFailure ??= failure;
      pages.push({ pageNumber: number, originalText: "", pageWidth: 0, pageHeight: 0, normalizedText: "", extractionMethod: null, confidence: null, status: "failed", errorCode: failure.code, errorMessage: "Page extraction failed." });
    }
  }
  return { pages, ocrFailure };
}
