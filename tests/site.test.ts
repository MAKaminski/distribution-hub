// A3: private repos never reach a published file. A4: the registries tick and tie.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Inventory, Repo } from "../cli/lib/inventory.ts";
import { ROOT } from "../cli/lib/io.ts";
import { loadCommands, loadProcesses } from "../cli/lib/registry.ts";
import { buildSite } from "../cli/lib/site.ts";
import { mergeTiers, readTiers, validateRow, type TierRow } from "../cli/lib/tiers.ts";

const repos = JSON.parse(readFileSync(join(ROOT, "fixtures", "repos.json"), "utf8")) as Repo[];
const inv: Inventory = { source: "fixture", fetched_at: "2026-11-28", repos };
const t = (repo: string, tier: TierRow["tier"], by: TierRow["decided_by"] = "human"): TierRow => ({ repo, tier, reason: "test", pinned: false, decided_by: by, decided_at: "2026-11-28" });

test("private tier and private-on-GitHub repos are absent from site data", () => {
  const data = buildSite(ROOT, inv, [t("ieee-cis-fraud", "flagship"), t("dealer-ops-pipeline", "private"), t("ops-notes", "flagship"), t("household-ledger", "lab")]);
  const names = JSON.stringify(data);
  for (const hidden of ["dealer-ops-pipeline", "ops-notes", "household-ledger"]) assert.ok(!names.includes(hidden), hidden);
  assert.equal(data.flagship.length, 1);
});

test("a row with listed: false never reaches site data, even as a flagship", () => {
  const data = buildSite(ROOT, inv, [{ ...t("ieee-cis-fraud", "flagship"), listed: false }, t("sankey-cli", "lab"), { ...t("dotfiles", "lab"), listed: false }]);
  const names = JSON.stringify(data);
  assert.ok(!names.includes("ieee-cis-fraud") && !names.includes("dotfiles"));
  assert.equal(data.lab.length, 1);
});

test("committed tiers.yaml holds no private row and the committed site data matches it", () => {
  const raw = readFileSync(join(ROOT, "tiers.yaml"), "utf8");
  assert.ok(!/tier:\s*private/.test(raw));
  const site = JSON.parse(readFileSync(join(ROOT, "src", "data", "site.json"), "utf8")) as { flagship: { name: string }[]; lab: { name: string }[] };
  const pub = readTiers(ROOT).rows.filter((r) => r.tier !== "private" && r.listed !== false).map((r) => r.repo).sort();
  assert.deepEqual([...site.flagship, ...site.lab].map((c) => c.name).sort(), pub);
});

test("tier rows: schema, and a human decision survives a merge", () => {
  assert.throws(() => validateRow({ ...t("x", "lab"), decided_at: "Thursday" }), /absolute date/);
  assert.throws(() => validateRow({ ...t("x", "lab"), reason: "w ".repeat(21) }), /20 words/);
  const merged = mergeTiers([t("x", "flagship", "human"), t("y", "lab", "model")], [t("x", "lab", "model"), t("y", "private", "model")]);
  assert.deepEqual(merged.map((r) => r.tier), ["flagship", "private"]);
});

test("registries: grammar, every command names a process, every process is traced, judgment has evals", () => {
  const reg = loadCommands(ROOT);
  const p = loadProcesses(ROOT);
  const ids = new Set(p.processes.map((x) => x.id));
  for (const c of reg.commands) {
    assert.match(c.id, /^[a-z]+\.[a-z]+$/, `${c.id} is off-grammar`);
    assert.ok(ids.has(c.process), `${c.id} names an unknown process ${c.process}`);
    assert.ok(c.returns && c.summary, `${c.id} has no return schema or summary`);
  }
  const traced = new Set(p.traces.flatMap((x) => x.processes));
  const written = new Set(p.states.flatMap((s) => s.written_by));
  for (const x of p.processes) {
    assert.match(x.id, /^(FE|BE|MW|AI|IN)\.[a-z.]+$/);
    assert.ok(traced.has(x.id), `${x.id} is in no use-case trace`);
    assert.ok(x.input && x.output && x.accept && x.budget && x.fails_as.length, `${x.id} card is incomplete`);
    if (x.steps.some((s) => s.kind === "judgment")) assert.ok(x.evals, `${x.id} has a judgment step and no eval pairs`);
    assert.ok(!x.steps.every((s) => s.kind === "judgment"), `${x.id} is judgment end to end`);
  }
  for (const s of p.states) for (const id of [...s.read_by, ...s.written_by]) assert.ok(ids.has(id), `state '${s.component}' names unknown process ${id}`);
  assert.ok(written.size > 0);
});
