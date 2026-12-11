import { createCanvas, type Canvas } from "@napi-rs/canvas";
import { getDocument, type PDFDocumentProxy, type PDFPageProxy } from "pdfjs-dist/legacy/build/pdf.mjs";
import { ProcessingFailure } from "./types.ts";

export const DEFAULT_MAX_PDF_PAGES = 100;
export const DEFAULT_MAX_PAGE_PIXELS = 18_000_000;
const RENDER_SCALE = 1.5;

export interface ExtractedPdfPage {
  pageNumber: number;
  originalText: string;
  pageWidth: number;
  pageHeight: number;
}

export interface PdfDocumentHandle {
  readonly pageCount: number;
  extractPage(pageNumber: number): Promise<ExtractedPdfPage>;
  renderPage(pageNumber: number, maxPixels?: number): Promise<Buffer>;
  close(): Promise<void>;
}

export interface PdfExtractor {
  open(buffer: Buffer): Promise<PdfDocumentHandle>;
}

class NapiCanvasFactory {
  constructor(_options?: unknown) {}
  create(width: number, height: number) {
    const canvas = createCanvas(width, height);
    return { canvas, context: canvas.getContext("2d") };
  }

  reset(canvasAndContext: { canvas: Canvas; context: ReturnType<Canvas["getContext"]> }, width: number, height: number): void {
    canvasAndContext.canvas.width = width;
    canvasAndContext.canvas.height = height;
  }

  destroy(canvasAndContext: { canvas: Canvas; context: ReturnType<Canvas["getContext"]> }): void {
    canvasAndContext.canvas.width = 0;
    canvasAndContext.canvas.height = 0;
  }

  getNoAlphaContext(canvas: Canvas) {
    return canvas.getContext("2d", { alpha: false });
  }
}

export class PdfJsExtractor implements PdfExtractor {
  private readonly maxPages: number;

  constructor(maxPages = DEFAULT_MAX_PDF_PAGES) {
    this.maxPages = maxPages;
  }

  async open(buffer: Buffer): Promise<PdfDocumentHandle> {
    if (buffer.length < 8 || buffer.subarray(0, 5).toString("ascii") !== "%PDF-") throw new ProcessingFailure("invalid_pdf", false);
    let document: PDFDocumentProxy;
    let destroyLoading: () => Promise<void>;
    try {
      const loading = getDocument({
        data: new Uint8Array(buffer),
        CanvasFactory: NapiCanvasFactory,
        disableFontFace: true,
        enableXfa: false,
        maxImageSize: DEFAULT_MAX_PAGE_PIXELS,
        stopAtErrors: true,
        useSystemFonts: true,
        verbosity: 0,
      });
      destroyLoading = () => loading.destroy();
      document = await loading.promise;
    } catch (error) {
      if (isPasswordError(error)) throw new ProcessingFailure("encrypted_pdf", false);
      throw new ProcessingFailure("invalid_pdf", false, error);
    }
    if (document.numPages > this.maxPages) {
      await destroyLoading();
      throw new ProcessingFailure("page_limit_exceeded", false);
    }

    return {
      pageCount: document.numPages,
      extractPage: async (pageNumber) => {
        const page = await getPage(document, pageNumber);
        const viewport = page.getViewport({ scale: 1 });
        const text = await page.getTextContent({ includeMarkedContent: false, disableNormalization: false });
        return {
          pageNumber,
          originalText: textItemsToText(text.items),
          pageWidth: viewport.width,
          pageHeight: viewport.height,
        };
      },
      renderPage: async (pageNumber, maxPixels = DEFAULT_MAX_PAGE_PIXELS) => {
        const page = await getPage(document, pageNumber);
        const base = page.getViewport({ scale: 1 });
        const pixelBoundScale = Math.sqrt(maxPixels / Math.max(1, base.width * base.height));
        const scale = Math.max(0.5, Math.min(RENDER_SCALE, pixelBoundScale));
        const viewport = page.getViewport({ scale });
        const width = Math.max(1, Math.ceil(viewport.width));
        const height = Math.max(1, Math.ceil(viewport.height));
        if (width * height > maxPixels) throw new ProcessingFailure("page_limit_exceeded", false);
        const canvas = createCanvas(width, height);
        try {
          await page.render({ canvas: canvas as unknown as HTMLCanvasElement, canvasContext: canvas.getContext("2d") as unknown as CanvasRenderingContext2D, viewport }).promise;
          return canvas.toBuffer("image/png");
        } finally {
          canvas.width = 0;
          canvas.height = 0;
        }
      },
      close: () => destroyLoading(),
    };
  }
}

async function getPage(document: PDFDocumentProxy, pageNumber: number): Promise<PDFPageProxy> {
  if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > document.numPages) throw new ProcessingFailure("invalid_pdf", false);
  try {
    return await document.getPage(pageNumber);
  } catch (error) {
    throw new ProcessingFailure("invalid_pdf", false, error);
  }
}

function textItemsToText(items: Array<unknown>): string {
  let text = "";
  let previousY: number | undefined;
  for (const rawItem of items) {
    if (!rawItem || typeof rawItem !== "object" || !("str" in rawItem) || typeof rawItem.str !== "string") continue;
    const item = rawItem as { str: string; hasEOL?: boolean; transform?: number[] };
    const value = item.str;
    if (!value) continue;
    const y = item.transform?.[5];
    const newLineByPosition = y !== undefined && previousY !== undefined && Math.abs(y - previousY) > 2.5;
    if (text && (item.hasEOL || newLineByPosition)) text = `${text.trimEnd()}\n`;
    else if (text && !text.endsWith(" ") && !text.endsWith("\n")) text += " ";
    text += value;
    if (y !== undefined) previousY = y;
    if (item.hasEOL && !text.endsWith("\n")) text += "\n";
  }
  return text.trim();
}

export function isPasswordError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { name?: unknown; code?: unknown };
  return candidate.name === "PasswordException" || candidate.code === 1 || candidate.code === 2;
}
