// tiers.yaml is the source of truth for public tiers. Rows tiered `private` are split into the
// gitignored tiers.private.yaml, so a private repo's name and reason are never committed.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { stringify } from "yaml";
import { UserError, readYamlIfExists } from "./io.ts";

export const TIERS = ["flagship", "lab", "private"] as const;
export type Tier = (typeof TIERS)[number];
export type DecidedBy = "human" | "model" | "rule";
export type TierRow = { repo: string; tier: Tier; reason: string; pinned: boolean; decided_by: DecidedBy; decided_at: string; listed?: boolean };

type TiersFile = { fixture?: boolean; repos: TierRow[] };

export const wordCount = (s: string): number => s.trim().split(/\s+/).filter(Boolean).length;

export function validateRow(r: TierRow): void {
  const bad = (m: string): never => {
    throw new UserError(`tiers: ${r?.repo ?? "(row)"}: ${m}`);
  };
  if (!r || typeof r.repo !== "string" || !r.repo) bad("repo is required");
  if (!TIERS.includes(r.tier)) bad(`tier must be one of ${TIERS.join(", ")}`);
  if (typeof r.reason !== "string" || wordCount(r.reason) > 20) bad("reason must be 20 words or fewer");
  if (typeof r.pinned !== "boolean") bad("pinned must be true or false");
  if (!["human", "model", "rule"].includes(r.decided_by)) bad("decided_by must be human, model or rule");
  if (r.listed !== undefined && typeof r.listed !== "boolean") bad("listed must be true or false when set");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(r.decided_at))) bad("decided_at must be an absolute date, YYYY-MM-DD");
}

export function readTiers(root: string): { rows: TierRow[]; fixture: boolean } {
  const pub = readYamlIfExists<TiersFile>(join(root, "tiers.yaml"), { repos: [] });
  const priv = readYamlIfExists<TiersFile>(join(root, "tiers.private.yaml"), { repos: [] });
  const rows = [...(pub.repos ?? []), ...(priv.repos ?? [])];
  rows.forEach(validateRow);
  const leaked = (pub.repos ?? []).filter((r) => r.tier === "private");
  if (leaked.length) throw new UserError(`tiers.yaml holds ${leaked.length} private row(s). Private rows belong in tiers.private.yaml (gitignored).`);
  return { rows, fixture: pub.fixture === true };
}

/** Merge proposals in. A row a human decided is never overwritten. */
export function mergeTiers(existing: TierRow[], proposed: TierRow[]): TierRow[] {
  const byRepo = new Map(existing.map((r) => [r.repo, r]));
  for (const p of proposed) {
    const cur = byRepo.get(p.repo);
    if (cur?.decided_by === "human") continue;
    byRepo.set(p.repo, { ...p, pinned: cur?.pinned ?? p.pinned });
  }
  return [...byRepo.values()].sort((a, b) => a.repo.localeCompare(b.repo));
}

export function writeTiers(root: string, rows: TierRow[], fixture: boolean): void {
  rows.forEach(validateRow);
  const head = (what: string): string =>
    `# ${what}\n# Edit a row by hand to overrule it: set decided_by: human and classify will leave it alone.\n`;
  const pub = rows.filter((r) => r.tier !== "private");
  const priv = rows.filter((r) => r.tier === "private");
  const pubDoc: TiersFile = fixture ? { fixture: true, repos: pub } : { repos: pub };
  writeFileSync(join(root, "tiers.yaml"), head("Public tiers (flagship, lab). Source of truth for the site and the apply plan.") + stringify(pubDoc));
  writeFileSync(join(root, "tiers.private.yaml"), head("Private tiers. Gitignored: never commit this file.") + stringify({ repos: priv }));
}
