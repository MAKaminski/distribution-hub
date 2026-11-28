// MW.github.repos.apply — MVP: plan only. This module imports nothing that can write to GitHub.
// Rung E1 adds a separate gh-write module that only this file may import.
import type { Inventory } from "./inventory.ts";
import { UserError } from "./io.ts";
import type { TierRow } from "./tiers.ts";

export type PlanRow = { repo: string; tier: string; now: string; action: string; effect: string };
export type ApplyOpts = { yes?: boolean; dryRun?: boolean; mode?: string; org?: string };

export function buildPlan(inv: Inventory, tiers: TierRow[], opts: ApplyOpts = {}): PlanRow[] {
  const mode = opts.mode ?? "org";
  const org = opts.org ?? "kaminski-labs";
  if (mode !== "org" && mode !== "topic") throw new UserError(`unknown --mode: ${mode}`);
  const byRepo = new Map(tiers.map((t) => [t.repo, t]));
  return inv.repos.map((r): PlanRow => {
    const t = byRepo.get(r.name);
    const now = [r.private ? "private" : "public", r.fork ? "fork" : "", r.archived ? "archived" : ""].filter(Boolean).join(", ");
    const out = (action: string, effect = ""): PlanRow => ({ repo: r.name, tier: t?.tier ?? "(none)", now, action, effect });
    if (!t) return out("none: unclassified", "Run 'dist repos classify --write' or add a row by hand.");
    if (r.archived) return out("none: archived", "Archived repos are left alone.");
    if (t.tier === "flagship") {
      if (r.private) return out("none: private flagship", "Making a repo public is never automated. Do it by hand if intended.");
      return t.pinned ? out("pin (manual)", "GitHub has no API for profile pins. Pin it from your profile page.") : out("none");
    }
    if (t.tier === "lab") {
      if (r.private) return out("none: already private");
      if (mode === "topic") return r.topics.includes("lab") ? out("none: has topic") : out("add topic 'lab'", "Reversible. URL and stars unchanged.");
      return out(`transfer to ${org}/${r.name}`, "URL changes (GitHub redirects the old one). Leaves your profile's repo list.");
    }
    return r.private ? out("none: already private") : out("make private", "Stars and watchers are lost for good. Public forks detach.");
  });
}

export function assertMode(opts: ApplyOpts, source: string): void {
  if (opts.yes && opts.dryRun) throw new UserError("Pass --dry-run or --yes, not both.");
  if (opts.yes && source === "fixture") throw new UserError("--yes is never allowed with --source fixture.");
  if (opts.yes) {
    throw new UserError("Refused: applying the plan ships in rung E1, after you approve the dry-run table. Nothing was changed.");
  }
}
