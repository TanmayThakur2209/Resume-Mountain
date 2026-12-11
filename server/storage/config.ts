import { homedir } from "node:os";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { z } from "zod";

const schema = z.object({
  LOCAL_STORAGE_ROOT: z.string().trim().min(1).optional(),
  MAX_DOCUMENT_SIZE_BYTES: z.coerce.number().int().min(1_024).max(100 * 1024 * 1024).default(20 * 1024 * 1024),
});

export interface LocalStorageConfig { root: string; maxDocumentSizeBytes: number }

export function parseLocalStorageConfig(environment: NodeJS.ProcessEnv = process.env, projectRoot = process.cwd()): LocalStorageConfig {
  const parsed = schema.safeParse(environment);
  if (!parsed.success) throw new Error(`Invalid local storage configuration: ${parsed.error.issues.map((issue) => issue.path.join(".")).join(", ")}`);
  const defaultRoot = resolve(environment.LOCALAPPDATA || resolve(homedir(), "AppData", "Local"), "ResumeMountain", "files");
  const configuredRoot = parsed.data.LOCAL_STORAGE_ROOT;
  if (configuredRoot && !isAbsolute(configuredRoot)) throw new Error("Invalid local storage configuration: LOCAL_STORAGE_ROOT must be absolute.");
  const root = resolve(configuredRoot || defaultRoot);
  const project = resolve(projectRoot);
  const pathFromProject = relative(project, root);
  const pathFromRoot = relative(root, project);
  const rootInsideProject = pathFromProject === "" || (!pathFromProject.startsWith(`..${sep}`) && pathFromProject !== "..");
  const projectInsideRoot = pathFromRoot === "" || (!pathFromRoot.startsWith(`..${sep}`) && pathFromRoot !== "..");
  if (rootInsideProject || projectInsideRoot) {
    throw new Error("Invalid local storage configuration: storage root must be outside the project directory.");
  }
  return { root, maxDocumentSizeBytes: parsed.data.MAX_DOCUMENT_SIZE_BYTES };
}
