import { readFileSync } from "node:fs";

export interface ReleaseMetadata {
  schemaVersion: 1;
  component: "backend";
  releaseId: string;
  artifactId: string;
}

/** Build identity only. Never return arbitrary build-file fields or environment values. */
export function readReleaseMetadata(): ReleaseMetadata | null {
  try {
    const value: unknown = JSON.parse(readFileSync(new URL("../release.json", import.meta.url), "utf8"));
    if (!value || typeof value !== "object") return null;
    const row = value as Record<string, unknown>;
    if (row.schemaVersion !== 1 || row.component !== "backend" ||
      typeof row.releaseId !== "string" || !/^[a-f0-9]{64}$/.test(row.releaseId) ||
      typeof row.artifactId !== "string" || !/^[a-f0-9]{64}$/.test(row.artifactId)) return null;
    return { schemaVersion: 1, component: "backend", releaseId: row.releaseId, artifactId: row.artifactId };
  } catch { return null; }
}
