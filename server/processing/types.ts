export type ProcessingErrorCode = "invalid_pdf" | "encrypted_pdf" | "page_limit_exceeded" | "document_too_large" | "text_limit_exceeded" | "ocr_unavailable" | "ocr_failed" | "ai_unavailable" | "ai_failed" | "profile_invalid" | "processing_timeout" | "storage_unavailable" | "unknown";

export class ProcessingFailure extends Error {
  readonly code: ProcessingErrorCode;
  readonly retryable: boolean;

  constructor(code: ProcessingErrorCode, retryable: boolean, cause?: unknown) {
    super(code, { cause });
    this.name = "ProcessingFailure";
    this.code = code;
    this.retryable = retryable;
  }
}

export interface OcrPageResult {
  text: string;
  confidence: number | null;
}

export interface OcrProvider {
  isAvailable(): Promise<boolean>;
  recognizePng(image: Buffer, signal?: AbortSignal): Promise<OcrPageResult>;
}
