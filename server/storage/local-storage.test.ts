import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Readable } from "node:stream";
import { test } from "node:test";
import { LocalFileStorage, sanitizeFilename } from "./local-storage.ts";
import { parseLocalStorageConfig } from "./config.ts";
import { StorageError } from "./types.ts";

const pdf = Buffer.from("%PDF-1.7\nfixture\n%%EOF");

async function fixture(maxDocumentSizeBytes = 1024) {
  const parent = await mkdtemp(join(tmpdir(), "rm-storage-test-"));
  const root = resolve(parent, "private-files");
  const storage = new LocalFileStorage({ root, maxDocumentSizeBytes });
  return { parent, root, storage };
}

test("local storage writes opaque PDF objects and verifies checksum when reading", async () => {
  const f = await fixture();
  try {
    const stored = await f.storage.put({ stream: Readable.from(pdf), originalFilename: "../../Candidate Resume.pdf", claimedMimeType: "application/pdf" });
    assert.match(stored.storageKey, /^[0-9a-f-]{36}$/i);
    assert.equal(stored.originalFilename, "Candidate Resume.pdf");
    assert.equal(stored.sha256Checksum, createHash("sha256").update(pdf).digest("hex"));
    assert.deepEqual(await readAll(await f.storage.get(stored.storageKey, stored.sha256Checksum)), pdf);
    assert.equal((await f.storage.getMetadata(stored.storageKey)).fileSizeBytes, pdf.length);
    assert.equal(await f.storage.exists(stored.storageKey), true);
    await assert.rejects(f.storage.get(stored.storageKey, "0".repeat(64)), (error: unknown) => error instanceof StorageError && error.code === "integrity_error");
    await writeFile(join(f.root, stored.storageKey.slice(0, 2), stored.storageKey), Buffer.from("%PDF-tampered"));
    await assert.rejects(f.storage.get(stored.storageKey, stored.sha256Checksum), (error: unknown) => error instanceof StorageError && error.code === "integrity_error");
  } finally { await rm(f.parent, { recursive: true, force: true }); }
});

test("storage rejects empty, oversized and mismatched PDF uploads without leaving partial objects", async () => {
  const f = await fixture(16);
  try {
    await assert.rejects(f.storage.put({ stream: Readable.from([]), originalFilename: "empty.pdf" }), (error: unknown) => error instanceof StorageError && error.code === "invalid_file");
    await assert.rejects(f.storage.put({ stream: Readable.from(Buffer.from("not a pdf")), originalFilename: "fake.pdf" }), (error: unknown) => error instanceof StorageError && error.code === "invalid_file");
    await assert.rejects(f.storage.put({ stream: Readable.from(pdf), originalFilename: "resume.pdf", claimedMimeType: "text/plain" }), (error: unknown) => error instanceof StorageError && error.code === "invalid_file");
    await assert.rejects(f.storage.put({ stream: Readable.from(pdf), originalFilename: "resume.pdf" }), (error: unknown) => error instanceof StorageError && error.code === "too_large");
    const failedStream = Readable.from((async function* () { yield Buffer.from("%PDF-"); throw new Error("stream stopped"); })());
    await assert.rejects(f.storage.put({ stream: failedStream, originalFilename: "broken.pdf" }), (error: unknown) => error instanceof StorageError && error.code === "storage_failure");
    assert.equal(await countObjects(f.root), 0);
  } finally { await rm(f.parent, { recursive: true, force: true }); }
});

test("keys cannot traverse storage paths and concurrent puts create distinct objects", async () => {
  const f = await fixture();
  try {
    await assert.rejects(f.storage.get("..\\secret", "0".repeat(64)), (error: unknown) => error instanceof StorageError && error.code === "not_found");
    const [one, two] = await Promise.all([
      f.storage.put({ stream: Readable.from(pdf), originalFilename: "one.pdf" }),
      f.storage.put({ stream: Readable.from(pdf), originalFilename: "two.pdf" }),
    ]);
    assert.notEqual(one.storageKey, two.storageKey);
    assert.equal(await countObjects(f.root), 2);
    await f.storage.delete(one.storageKey);
    assert.equal(await f.storage.exists(one.storageKey), false);
  } finally { await rm(f.parent, { recursive: true, force: true }); }
});

test("filename sanitation is display metadata only", () => {
  assert.equal(sanitizeFilename("C:\\users\\..\\resume.pdf"), "resume.pdf");
  assert.throws(() => sanitizeFilename("..."), StorageError);
});

test("storage config rejects roots inside or above the repository", () => {
  const base = resolve(tmpdir(), "resume-mountain-config-test");
  const project = join(base, "work", "project");
  const env = (root: string) => ({ LOCAL_STORAGE_ROOT: root } as NodeJS.ProcessEnv);
  assert.throws(() => parseLocalStorageConfig(env(join("relative", "uploads")), project));
  assert.throws(() => parseLocalStorageConfig(env(join(project, "uploads")), project));
  assert.throws(() => parseLocalStorageConfig(env(join(base, "work")), project));
  assert.equal(parseLocalStorageConfig(env(join(base, "local-data", "resume-mountain")), project).maxDocumentSizeBytes, 20 * 1024 * 1024);
});

async function readAll(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

async function countObjects(root: string): Promise<number> {
  let total = 0;
  async function visit(directory: string): Promise<void> {
    for (const entry of await readdir(directory, { withFileTypes: true }).catch(() => [])) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) await visit(path);
      else if (entry.isFile()) total++;
    }
  }
  await visit(root);
  return total;
}
