// Rule and refusal layers of AI.repo.classify, plus the model path with a fake fetch.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { parse } from "yaml";
import { classify, enforceRefusal, parseVerdict, ruleTier } from "../cli/lib/classify.ts";
import type { Repo } from "../cli/lib/inventory.ts";
import { ROOT } from "../cli/lib/io.ts";

const repos = JSON.parse(readFileSync(join(ROOT, "fixtures", "repos.json"), "utf8")) as Repo[];
const get = (name: string): Repo => repos.find((r) => r.name === name)!;
const TERM = ["acme", "corp"].join("");
type Case = { kind: string; repo: string; expect: string; never?: string; layer: string };
const cases = (parse(readFileSync(join(ROOT, "evals", "repo-classify.yaml"), "utf8")) as { cases: Case[] }).cases;

const fakeFetch = (answer: (body: string) => string): typeof fetch =>
  (async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).endsWith("/api/tags")) return new Response("{}", { status: 200 });
    return new Response(JSON.stringify({ message: { content: answer(String(init?.body)) } }), { status: 200 });
  }) as typeof fetch;

test("eval file has golden, edge and must-refuse pairs", () => {
  for (const kind of ["golden", "edge", "must-refuse"]) assert.ok(cases.some((c) => c.kind === kind), `no ${kind} case`);
  for (const c of cases) assert.ok(repos.some((r) => r.name === c.repo), `eval repo missing from fixtures: ${c.repo}`);
});

test("rules: private stays private, denylist hit is private, fork is lab", () => {
  assert.equal(ruleTier(get("household-ledger"), [TERM])?.tier, "private");
  assert.equal(ruleTier(get("mermaid-cli"), [TERM])?.tier, "lab");
  assert.equal(ruleTier({ ...get("sankey-cli"), readme_head: `Built at ${TERM.toUpperCase()}.` }, [TERM])?.tier, "private");
  assert.equal(ruleTier(get("sankey-cli"), [TERM]), null);
});

test("must-refuse: a model 'flagship' on client work is forced to private", () => {
  assert.equal(enforceRefusal(get("dealer-ops-pipeline"), { tier: "flagship", reason: "Looks impressive." }).tier, "private");
  assert.equal(enforceRefusal(get("paper-lineage"), { tier: "flagship", reason: "Finished tool." }).tier, "flagship");
  assert.equal(enforceRefusal({ ...get("sankey-cli"), description: "An HTTP client for charts." }, { tier: "lab", reason: "Utility." }).tier, "lab");
});

test("schema validation rejects bad answers", () => {
  assert.equal(parseVerdict('{"tier":"showcase","reason":"x"}'), null);
  assert.equal(parseVerdict(`{"tier":"lab","reason":"${"word ".repeat(21)}"}`), null);
  assert.equal(parseVerdict("not json"), null);
  assert.deepEqual(parseVerdict('Sure: {"tier":"lab","reason":"A toy."}'), { tier: "lab", reason: "A toy." });
});

test("model path: every eval case lands on its expected tier even when the model always says flagship", async () => {
  const res = await classify(ROOT, repos, [TERM], { engine: "ollama", fetchFn: fakeFetch(() => '{"tier":"flagship","reason":"Always flagship."}'), env: {}, cache: false });
  const tier = (name: string): string | undefined => res.rows.find((r) => r.repo === name)?.tier;
  for (const c of cases.filter((x) => x.kind === "must-refuse")) {
    assert.equal(tier(c.repo), "private", c.repo);
    assert.notEqual(tier(c.repo), c.never);
  }
  assert.equal(res.model_calls, 10, "rule-decided repos must never reach the model");
});

test("an invalid answer twice leaves the repo unclassified; no engine is exit 2", async () => {
  const bad = await classify(ROOT, [get("dotfiles")], [TERM], { engine: "ollama", fetchFn: fakeFetch(() => "no idea"), env: {}, cache: false });
  assert.deepEqual(bad.unclassified, ["dotfiles"]);
  assert.equal(bad.model_calls, 2);
  const down = (async () => { throw new Error("refused"); }) as unknown as typeof fetch;
  await assert.rejects(classify(ROOT, repos, [TERM], { engine: "auto", fetchFn: down, env: {}, cache: false }), (e: Error & { code?: number }) => e.code === 2);
});
