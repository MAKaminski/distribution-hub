// Shared CLI plumbing: errors with exit codes, stderr logging, table output.
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

/** Exit 1: bad input, a refused action, or a guard finding. */
export class UserError extends Error {
  code = 1;
}
/** Exit 2: an upstream call failed or required configuration is missing. */
export class UpstreamError extends Error {
  code = 2;
}

export const log = (msg: string): void => {
  process.stderr.write(msg + "\n");
};

export function readYaml<T>(path: string): T {
  return parse(readFileSync(path, "utf8")) as T;
}

export function readYamlIfExists<T>(path: string, fallback: T): T {
  return existsSync(path) ? ((parse(readFileSync(path, "utf8")) as T) ?? fallback) : fallback;
}

export function table(rows: Record<string, unknown>[], cols?: string[]): string {
  if (rows.length === 0) return "(no rows)";
  const keys = cols ?? Object.keys(rows[0]);
  const cell = (v: unknown): string => (v === undefined || v === null ? "" : String(v));
  const widths = keys.map((k) => Math.max(k.length, ...rows.map((r) => cell(r[k]).length)));
  const line = (vals: string[]): string => vals.map((v, i) => v.padEnd(widths[i])).join("  ").trimEnd();
  return [line(keys), line(widths.map((w) => "-".repeat(w))), ...rows.map((r) => line(keys.map((k) => cell(r[k]))))].join("\n");
}

export const today = (): string => new Date().toISOString().slice(0, 10);
