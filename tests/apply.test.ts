// A2: no repo can be changed without --yes, and in the MVP not even with it.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { assertMode, buildPlan } from "../cli/lib/apply.ts";
import { assertQueryOnly, ghQuery } from "../cli/lib/gh-read.ts";
import { toRepo, type Inventory, type Repo } from "../cli/lib/inventory.ts";
import { ROOT } from "../cli/lib/io.ts";
import type { TierRow } from "../cli/lib/tiers.ts";

const repos = JSON.parse(readFileSync(join(ROOT, "fixtures", "repos.json"), "utf8")) as Repo[];
const inv: Inventory = { source: "fixture", fetched_at: "2026-11-28", repos };
const t = (repo: string, tier: TierRow["tier"], pinned = false): TierRow => ({ repo, tier, reason: "test", pinned, decided_by: "human", decided_at: "2026-11-28" });

test("--yes is refused in the MVP, with either source, and never with --dry-run", () => {
  assert.throws(() => assertMode({ yes: true }, "github"), /rung E1/);
  assert.throws(() => assertMode({ yes: true }, "fixture"), /fixture/);
  assert.throws(() => assertMode({ yes: true, dryRun: true }, "github"), /not both/);
  assert.doesNotThrow(() => assertMode({}, "github"));
});

test("plan rows: pin is manual, private loses stars, topic mode is offered, public is never automated", () => {
  const tiers = [t("ieee-cis-fraud", "flagship", true), t("sankey-cli", "lab"), t("dealer-ops-pipeline", "private"), t("ops-notes", "flagship")];
  const plan = buildPlan(inv, tiers);
  const row = (n: string) => plan.find((p) => p.repo === n)!;
  assert.equal(row("ieee-cis-fraud").action, "pin (manual)");
  assert.match(row("sankey-cli").action, /^transfer to kaminski-labs\//);
  assert.equal(row("dealer-ops-pipeline").action, "make private");
  assert.match(row("ops-notes").action, /^none/);
  assert.match(row("dotfiles").action, /unclassified/);
  assert.equal(buildPlan(inv, tiers, { mode: "topic" }).find((p) => p.repo === "sankey-cli")!.action, "add topic 'lab'");
});

test("the GitHub wrapper only sends queries", async () => {
  assert.throws(() => assertQueryOnly("mutation { updateRepository(input:{}) { clientMutationId } }"), /only GraphQL queries/);
  assert.doesNotThrow(() => assertQueryOnly('query { viewer { login } } # mutation in a comment'));
  const calls: string[][] = [];
  const data = await ghQuery<{ ok: boolean }>("query { viewer { login } }", {}, async (args) => (calls.push(args), '{"data":{"ok":true}}'));
  assert.equal(data.ok, true);
  assert.deepEqual(calls[0].slice(0, 2), ["api", "graphql"]);
  assert.ok(!calls[0].some((a) => /^(-X|--method|--input)$/.test(a)));
});

test("a GraphQL node maps to the Repo shape, README cut to 2 KB", () => {
  const r = toRepo({ name: "x", description: null, isFork: false, isPrivate: true, isArchived: false, stargazerCount: 2, pushedAt: "2026-11-01T10:00:00Z", url: "u",
    languages: { nodes: [{ name: "Go" }] }, repositoryTopics: { nodes: [{ topic: { name: "lab" } }] }, readme: { text: "a".repeat(5000) } });
  assert.equal(r.readme_head.length, 2048);
  assert.deepEqual([r.private, r.pushed_at, r.languages[0], r.topics[0], r.description], [true, "2026-11-01", "Go", "lab", ""]);
});

test("import graph: only gh-read may start gh or name a write method", () => {
  const dir = join(ROOT, "cli", "lib");
  const files = [...readdirSync(dir).map((f) => join(dir, f)), join(ROOT, "cli", "dist.ts")];
  for (const f of files) {
    const src = readFileSync(f, "utf8");
    if (f.endsWith("gh-read.ts")) continue;
    assert.ok(!/execFile\("gh"|spawn\("gh"/.test(src), `${f} starts gh directly`);
    assert.ok(!/--method|"-X"|\b(PATCH|DELETE|PUT)\b/.test(src), `${f} names an HTTP write method`);
  }
  assert.ok(!readdirSync(dir).includes("gh-write.ts"), "gh-write.ts must not exist before rung E1");
});
