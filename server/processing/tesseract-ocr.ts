import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { OcrPageResult, OcrProvider } from "./types.ts";
import { ProcessingFailure } from "./types.ts";

const MAX_TSV_BYTES = 2 * 1024 * 1024;
const MAX_STDERR_BYTES = 24 * 1024;
const OCR_TIMEOUT_MS = 45_000;

export class TesseractOcrProvider implements OcrProvider {
  private readonly executable: string;
  private readonly languages: string;
  private readonly tessdataPrefix?: string;
  private availability?: Promise<boolean>;

  constructor(options: { executable?: string; languages?: string; tessdataPrefix?: string } = {}) {
    this.executable = options.executable ?? process.env.TESSERACT_PATH ?? "tesseract";
    this.languages = options.languages ?? process.env.TESSERACT_LANGUAGES ?? "eng";
    this.tessdataPrefix = options.tessdataPrefix ?? process.env.TESSDATA_PREFIX;
  }

  async isAvailable(): Promise<boolean> {
    this.availability ??= runCommand(this.executable, ["--version"], this.tessdataPrefix, 5_000, 16 * 1024)
      .then(() => true)
      .catch(() => false);
    return this.availability;
  }

  async recognizePng(image: Buffer, signal?: AbortSignal): Promise<OcrPageResult> {
    if (!await this.isAvailable()) throw new ProcessingFailure("ocr_unavailable", false);
    const directory = await mkdtemp(join(tmpdir(), "resume-mountain-ocr-"));
    const path = join(directory, "page.png");
    try {
      await writeFile(path, image, { flag: "wx", mode: 0o600 });
      const result = await runCommand(this.executable, [path, "stdout", "-l", this.languages, "tsv"], this.tessdataPrefix, OCR_TIMEOUT_MS, MAX_TSV_BYTES, signal);
      return parseTesseractTsv(result.stdout);
    } catch (error) {
      if (error instanceof ProcessingFailure) throw error;
      if (isAbort(error) || signal?.aborted) throw new ProcessingFailure("processing_timeout", true, error);
      if (isMissingExecutable(error)) throw new ProcessingFailure("ocr_unavailable", false, error);
      throw new ProcessingFailure("ocr_failed", true, error);
    } finally {
      await rm(directory, { recursive: true, force: true }).catch(() => {});
    }
  }
}

interface CommandResult { stdout: string; stderr: string }

function runCommand(executable: string, args: string[], tessdataPrefix: string | undefined, timeoutMs: number, maxStdout: number, signal?: AbortSignal): Promise<CommandResult> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason ?? new Error("aborted"));
    const child = spawn(executable, args, {
      windowsHide: true,
      shell: false,
      env: tessdataPrefix ? { ...process.env, TESSDATA_PREFIX: tessdataPrefix } : process.env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const output: Buffer[] = [];
    const errors: Buffer[] = [];
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let settled = false;
    let stopError: Error | undefined;
    const finish = (error?: Error, value?: CommandResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      if (error) reject(error);
      else resolve(value!);
    };
    const abort = () => { stopError = new ProcessingFailure("processing_timeout", true, signal?.reason); child.kill(); };
    const timer = setTimeout(() => { stopError = new ProcessingFailure("processing_timeout", true); child.kill(); }, timeoutMs);
    signal?.addEventListener("abort", abort, { once: true });
    child.stdout.on("data", (chunk: Buffer) => {
      stdoutBytes += chunk.length;
      if (stdoutBytes > maxStdout) { child.kill(); finish(new ProcessingFailure("ocr_failed", false)); return; }
      output.push(chunk);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderrBytes += chunk.length;
      if (stderrBytes <= MAX_STDERR_BYTES) errors.push(chunk);
    });
    child.once("error", (error) => finish(error));
    child.once("close", (code) => {
      if (settled) return;
      if (stopError) return finish(stopError);
      if (code !== 0) return finish(new Error("Tesseract exited unsuccessfully."));
      finish(undefined, { stdout: Buffer.concat(output).toString("utf8"), stderr: Buffer.concat(errors).toString("utf8") });
    });
  });
}

export function parseTesseractTsv(tsv: string): OcrPageResult {
  const lines = new Map<string, string[]>();
  const confidences: number[] = [];
  for (const row of tsv.split(/\r?\n/).slice(1)) {
    const columns = row.split("\t");
    if (columns.length < 12) continue;
    const level = columns[0];
    const text = columns.slice(11).join("\t").trim();
    const confidence = Number(columns[10]);
    if (level !== "5" || !text) continue;
    const key = columns.slice(1, 5).join(":");
    const words = lines.get(key) ?? [];
    words.push(text);
    lines.set(key, words);
    if (Number.isFinite(confidence) && confidence >= 0) confidences.push(confidence);
  }
  const text = [...lines.values()].map((words) => words.join(" ")).join("\n").trim();
  return { text, confidence: confidences.length ? Math.round(confidences.reduce((sum, value) => sum + value, 0) / confidences.length) : null };
}

function isMissingExecutable(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && "code" in error && (error as { code?: unknown }).code === "ENOENT");
}

function isAbort(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}
