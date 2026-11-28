#!/usr/bin/env node
// dist <noun> <verb> [flags] — the dispatcher. Commands, flags and help come from commands.yaml.
import { parseArgs } from "node:util";
import { assertMode, buildPlan } from "./lib/apply.ts";
import { classify } from "./lib/classify.ts";
import { buildDocs } from "./lib/docs.ts";
import { check, loadTerms } from "./lib/guard.ts";
import { listRepos, loadInventory, type Source } from "./lib/inventory.ts";
import { ROOT, UserError, log, table } from "./lib/io.ts";
import { helpAll, helpOne, loadCommands, type Command } from "./lib/registry.ts";
import { buildProfile, buildSite, writeSite } from "./lib/site.ts";
import { mergeTiers, readTiers, writeTiers } from "./lib/tiers.ts";

type Flags = Record<string, string | boolean | undefined>;
type Result = { json: unknown; text: string; exit?: number };
type Handler = (flags: Flags, args: string[]) => Promise<Result> | Result;

const src = (f: Flags): Source => f.source as Source;

const handlers: Record<string, Handler> = {
  "repos.list": async (f) => {
    const inv = await listRepos(ROOT, src(f));
    const rows = inv.repos.map((r) => ({ repo: r.name, visibility: r.private ? "private" : "public", fork: r.fork ? "fork" : "", language: r.languages[0] ?? "", stars: r.stars, pushed: r.pushed_at }));
    return { json: inv.repos, text: `${table(rows)}\n\n${inv.repos.length} repos · source: ${inv.source}` };
  },
  "repos.classify": async (f) => {
    const inv = await loadInventory(ROOT, src(f));
    const res = await classify(ROOT, inv.repos, loadTerms(ROOT), { engine: String(f.engine) });
    if (f.write) {
      const cur = readTiers(ROOT);
      writeTiers(ROOT, mergeTiers(cur.rows, res.rows), inv.source === "fixture");
      log("Wrote tiers.yaml and tiers.private.yaml. Rows you decided by hand were kept.");
    }
    const rows = res.rows.map((r) => ({ repo: r.repo, tier: r.tier, by: r.decided_by, reason: r.reason }));
    const tail = [`${res.rows.length} tiered · ${res.unclassified.length} unclassified · engine: ${res.engine} · cache hits: ${res.cache_hits} · model calls: ${res.model_calls}`];
    if (res.unclassified.length) tail.push(`Unclassified (need a model or a row by hand): ${res.unclassified.join(", ")}`);
    if (!f.write) tail.push("Nothing was written. Add --write to merge these into tiers.yaml.");
    return { json: res, text: `${table(rows)}\n\n${tail.join("\n")}` };
  },
  "repos.apply": async (f) => {
    const opts = { yes: f.yes === true, dryRun: f["dry-run"] === true, mode: String(f.mode), org: String(f.org) };
    assertMode(opts, String(f.source));
    const inv = await loadInventory(ROOT, src(f));
    const plan = buildPlan(inv, readTiers(ROOT).rows, opts);
    const changes = plan.filter((p) => !p.action.startsWith("none")).length;
    return { json: plan, text: `${table(plan)}\n\nDRY RUN · ${changes} of ${plan.length} repos would change · source: ${inv.source} · nothing was changed on GitHub.` };
  },
  "site.build": async (f) => {
    const inv = await loadInventory(ROOT, src(f));
    const data = buildSite(ROOT, inv, readTiers(ROOT).rows);
    writeSite(ROOT, data);
    return { json: data, text: `Wrote src/data/site.json · ${data.flagship.length} flagship · ${data.lab.length} lab · ${data.posts.length} posts · source: ${data.source}` };
  },
  "profile.build": async () => {
    const inv = await loadInventory(ROOT, readTiers(ROOT).fixture ? "fixture" : "github");
    const out = buildProfile(ROOT, readTiers(ROOT).rows, inv);
    return { json: out, text: `Wrote ${out.path} · ${out.flagship} flagship repos. Copy it to your profile repo by hand.` };
  },
  "post.draft": () => {
    throw new UserError("post draft ships in rung E2. Nothing was drafted.");
  },
  "guard.check": (f, args) => {
    const res = check(ROOT, { paths: args, git: f.git === true });
    const text = res.findings.length
      ? `${table(res.findings)}\n\nFAIL · ${res.findings.length} finding(s) in ${res.scanned} items. Terms are numbered by their line in the denylist.`
      : `PASS · ${res.scanned} items scanned · 0 findings`;
    return { json: res, text, exit: res.findings.length ? 1 : 0 };
  },
  "docs.build": (f) => {
    const res = buildDocs(ROOT, f.check === true);
    return { json: res, text: res.changed.length ? `Updated blocks: ${res.changed.join(", ")}` : "ARCHITECTURE.md is up to date." };
  },
};

async function main(argv: string[]): Promise<number> {
  const reg = loadCommands(ROOT);
  const [noun, verb, ...rest] = argv;
  if (!noun || noun.startsWith("-")) {
    process.stdout.write(helpAll(reg) + "\n");
    return noun === "--help" || noun === "-h" ? 0 : 1;
  }
  const cmd: Command | undefined = reg.commands.find((c) => c.id === `${noun}.${verb}`);
  if (!cmd) throw new UserError(`Unknown command: ${reg.tool} ${noun} ${verb ?? ""}`.trim() + `\nRun '${reg.tool} --help' for the list.`);
  const options: Record<string, { type: "string" | "boolean"; default?: string }> = { json: { type: "boolean" }, help: { type: "boolean" } };
  for (const fl of cmd.flags) options[fl.name] = fl.default !== undefined ? { type: fl.type, default: fl.default } : { type: fl.type };
  let parsed: { values: Flags; positionals: string[] };
  try {
    parsed = parseArgs({ args: rest, options, allowPositionals: Boolean(cmd.args) }) as { values: Flags; positionals: string[] };
  } catch (e) {
    throw new UserError(`${(e as Error).message}\n\n${helpOne(cmd, reg)}`);
  }
  if (parsed.values.help) {
    process.stdout.write(helpOne(cmd, reg) + "\n");
    return 0;
  }
  for (const fl of cmd.flags) {
    const v = parsed.values[fl.name];
    if (fl.choices && typeof v === "string" && !fl.choices.includes(v)) throw new UserError(`--${fl.name} must be one of: ${fl.choices.join(", ")}`);
  }
  const res = await handlers[cmd.id](parsed.values, parsed.positionals);
  process.stdout.write((parsed.values.json ? JSON.stringify(res.json, null, 2) : res.text) + "\n");
  return res.exit ?? 0;
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (e: Error & { code?: unknown }) => {
    log(`error: ${e.message}`);
    process.exitCode = typeof e.code === "number" ? e.code : 2;
  },
);
