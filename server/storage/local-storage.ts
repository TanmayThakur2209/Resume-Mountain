import { createHash, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { link, lstat, mkdir, mkdtemp, realpath, rm } from "node:fs/promises";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";
import { Transform, type Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { LocalStorageConfig } from "./config.ts";
import { StorageError, type FileStorageProvider, type PutFileInput, type StoredFileMetadata } from "./types.ts";

const keyPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const pdfSignature = Buffer.from("%PDF-");

export class LocalFileStorage implements FileStorageProvider {
  private readonly config: LocalStorageConfig;

  constructor(config: LocalStorageConfig) {
    this.config = config;
  }

  async put(input: PutFileInput): Promise<StoredFileMetadata> {
    const originalFilename = sanitizeFilename(input.originalFilename);
    if (!originalFilename.toLowerCase().endsWith(".pdf") || (input.claimedMimeType && input.claimedMimeType.toLowerCase() !== "application/pdf")) throw new StorageError("invalid_file");
    await mkdir(this.config.root, { recursive: true, mode: 0o700 });
    await this.assertRootSafe();
    // Keep the staging file on the same volume as the final object so the final hard-link is atomic.
    const workRoot = join(this.config.root, ".staging");
    await mkdir(workRoot, { recursive: true, mode: 0o700 });
    const workRootInfo = await lstat(workRoot);
    if (!workRootInfo.isDirectory() || workRootInfo.isSymbolicLink()) throw new StorageError("configuration_error");
    const workDir = await mkdtemp(join(workRoot, "upload-"));
    const temporaryPath = join(workDir, "incoming.part");
    const key = randomUUID();
    const finalPath = await this.resolveKey(key, true);
    let size = 0;
    let prefix = Buffer.alloc(0);
    const digest = createHash("sha256");
    let failed = false;
    let published = false;
    const inspector = new Transform({
      transform: (chunk: Buffer, _encoding, callback) => {
        size += chunk.length;
        if (size > this.config.maxDocumentSizeBytes) return callback(new StorageError("too_large"));
        if (prefix.length < pdfSignature.length) prefix = Buffer.concat([prefix, chunk.subarray(0, pdfSignature.length - prefix.length)]);
        digest.update(chunk);
        callback(null, chunk);
      },
    });
    try {
      await pipeline(input.stream, inspector, createWriteStream(temporaryPath, { flags: "wx", mode: 0o600 }));
      if (size === 0 || !prefix.equals(pdfSignature)) throw new StorageError("invalid_file");
      await link(temporaryPath, finalPath);
      published = true;
      const sha256Checksum = digest.digest("hex");
      return { storageKey: key, mimeType: "application/pdf", fileSizeBytes: size, sha256Checksum, originalFilename, createdAt: new Date() };
    } catch (error) {
      failed = true;
      if (error instanceof StorageError) throw error;
      throw new StorageError("storage_failure");
    } finally {
      await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
      if (failed && published) await rm(finalPath, { force: true }).catch(() => undefined);
    }
  }

  async get(storageKey: string, expectedSha256: string): Promise<Readable> {
    const path = await this.resolveKey(storageKey);
    const metadata = await this.inspectFile(path);
    if (metadata.sha256Checksum !== expectedSha256.toLowerCase()) throw new StorageError("integrity_error");
    return createReadStream(path);
  }

  async delete(storageKey: string): Promise<void> {
    const path = await this.resolveKey(storageKey);
    await rm(path, { force: true }).catch(() => { throw new StorageError("storage_failure"); });
  }

  async exists(storageKey: string): Promise<boolean> {
    try {
      const path = await this.resolveKey(storageKey);
      const details = await lstat(path);
      return details.isFile() && !details.isSymbolicLink();
    } catch (error) {
      if ((error instanceof StorageError && error.code === "not_found") || (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT")) return false;
      throw error;
    }
  }

  async getMetadata(storageKey: string): Promise<Omit<StoredFileMetadata, "originalFilename">> {
    const path = await this.resolveKey(storageKey);
    const metadata = await this.inspectFile(path);
    return { storageKey, mimeType: "application/pdf", fileSizeBytes: metadata.fileSizeBytes, sha256Checksum: metadata.sha256Checksum, createdAt: metadata.createdAt };
  }

  private async resolveKey(key: string, createShard = false): Promise<string> {
    if (!keyPattern.test(key) || isAbsolute(key) || key.includes("/") || key.includes("\\") || key.includes("..")) throw new StorageError("not_found");
    const shard = key.slice(0, 2);
    const root = resolve(this.config.root);
    const shardPath = join(root, shard);
    if (createShard) await mkdir(shardPath, { recursive: true, mode: 0o700 });
    try {
      const rootReal = await realpath(root);
      const shardInfo = await lstat(shardPath);
      if (!shardInfo.isDirectory() || shardInfo.isSymbolicLink()) throw new StorageError("storage_failure");
      const shardReal = await realpath(shardPath);
      const fromRoot = relative(rootReal, shardReal);
      if (fromRoot.startsWith(`..${sep}`) || fromRoot === ".." || isAbsolute(fromRoot)) throw new StorageError("storage_failure");
      const target = resolve(shardReal, key);
      const fromShard = relative(shardReal, target);
      if (fromShard.startsWith(`..${sep}`) || fromShard === ".." || isAbsolute(fromShard)) throw new StorageError("not_found");
      return target;
    } catch (error) {
      if (error instanceof StorageError) throw error;
      throw new StorageError("not_found");
    }
  }

  private async assertRootSafe(): Promise<void> {
    const rootInfo = await lstat(this.config.root);
    if (!rootInfo.isDirectory() || rootInfo.isSymbolicLink()) throw new StorageError("configuration_error");
    const root = await realpath(this.config.root);
    const projectRoot = await realpath(process.cwd());
    const fromProject = relative(projectRoot, root);
    const fromRoot = relative(root, projectRoot);
    const rootInsideProject = fromProject === "" || (!fromProject.startsWith(`..${sep}`) && fromProject !== "..");
    const projectInsideRoot = fromRoot === "" || (!fromRoot.startsWith(`..${sep}`) && fromRoot !== "..");
    if (rootInsideProject || projectInsideRoot) throw new StorageError("configuration_error");
  }

  private async inspectFile(path: string): Promise<{ fileSizeBytes: number; sha256Checksum: string; createdAt: Date }> {
    try {
      const details = await lstat(path);
      if (!details.isFile() || details.isSymbolicLink()) throw new StorageError("not_found");
      const hash = createHash("sha256");
      let size = 0;
      for await (const chunk of createReadStream(path)) { size += (chunk as Buffer).length; hash.update(chunk as Buffer); }
      return { fileSizeBytes: size, sha256Checksum: hash.digest("hex"), createdAt: details.birthtime };
    } catch (error) {
      if (error instanceof StorageError) throw error;
      throw new StorageError("not_found");
    }
  }
}

export function sanitizeFilename(value: string): string {
  const leaf = basename(value.replaceAll("\\", "/"));
  const sanitized = leaf.replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, "_").replace(/^\.+/, "").trim().slice(0, 255);
  if (!sanitized || sanitized === "." || sanitized === "..") throw new StorageError("invalid_file");
  return sanitized;
}
