import type { Readable } from "node:stream";

export interface StoredFileMetadata {
  storageKey: string;
  mimeType: "application/pdf";
  fileSizeBytes: number;
  sha256Checksum: string;
  originalFilename: string;
  createdAt: Date;
}

export interface PutFileInput {
  stream: Readable;
  originalFilename: string;
  claimedMimeType?: string;
}

export interface FileStorageProvider {
  put(input: PutFileInput): Promise<StoredFileMetadata>;
  get(storageKey: string, expectedSha256: string): Promise<Readable>;
  delete(storageKey: string): Promise<void>;
  exists(storageKey: string): Promise<boolean>;
  getMetadata(storageKey: string): Promise<Omit<StoredFileMetadata, "originalFilename">>;
}

export class StorageError extends Error {
  readonly code: "invalid_file" | "too_large" | "not_found" | "integrity_error" | "configuration_error" | "storage_failure";

  constructor(code: "invalid_file" | "too_large" | "not_found" | "integrity_error" | "configuration_error" | "storage_failure") {
    super(code);
    this.code = code;
    this.name = "StorageError";
  }
}
