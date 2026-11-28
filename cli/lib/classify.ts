// AI.repo.classify — rule steps around one judgment step.
//   1 rule      already private, or the text hits the denylist      -> private
//   2 rule      fork                                                -> lab
//   3 rule      exact-input cache: sha256(inputs + prompt version + model)
//   4 judgment  {tier, reason} from Ollama (Tier 1) or Haiku (Tier 2)
//   5 rule      schema validation, one retry, else unclassified
//   6 rule      a model "flagship" on text that reads like client work is forced to private
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { scanText } from "./guard.ts";
import type { Repo } from "./inventory.ts";
import { UpstreamError, UserError, log, today } from "./io.ts";
import { TIERS, wordCount, type Tier, type TierRow } from "./tiers.ts";

export const PROMPT_VERSION = "repo-classify.v1";
export const HAIKU_MODEL = "claude-haiku-5-5";
export const OLLAMA_URL = "http://localhost:11434";

export const SYSTEM_PROMPT = `You sort one GitHub repository into a tier for a public portfolio.
The owner ships LLM agents in regulated lending (underwriting, collections, servicing) and wants AI labs and credit funds to see the strongest work first.
Tiers:
- flagship: finished, substantive work that shows evals, latency, cost math, credit or fraud modelling, or agent engineering, on public data.
- lab: experiments, toys, half-finished projects, utilities, configuration. Still fine to show.
- private: anything that references a client, an employer's internal systems, an NDA, or non-public business data. When unsure between private and anything else, answer private.
Use only the fields given. Reply with JSON only: {"tier":"flagship|lab|private","reason":"20 words or fewer"}`;

/** Text that reads like client or internal work. Deliberately narrow: "HTTP client" must not match. */
export const CLIENT_REF = /\b(nda|non-disclosure|confidential|proprietary|client (data|engagement|work|project)|for a client|internal (data|use|only|tool)|customer data)\b/i;

export type Engine = "ollama" | "haiku" | "rules";
export type Verdict = { tier: Tier; reason: string };
export type FetchFn = typeof fetch;
export type ClassifyResult = { rows: TierRow[]; unclassified: string[]; engine: Engine; cache_hits: number; model_calls: number };

const repoText = (r: Repo): string => `${r.name}\n${r.description}\n${r.readme_head}`;
const row = (r: Repo, v: Verdict, by: TierRow["decided_by"]): TierRow => ({ repo: r.name, tier: v.tier, reason: v.reason, pinned: false, decided_by: by, decided_at: today() });

export function ruleTier(r: Repo, terms: string[]): Verdict | null {
  if (r.private) return { tier: "private", reason: "Already private on GitHub." };
  if (scanText(repoText(r), terms, r.name).length > 0) return { tier: "private", reason: "Name or text matches the denylist." };
  if (r.fork) return { tier: "lab", reason: "Fork of someone else's project." };
  return null;
}

export function parseVerdict(raw: string): Verdict | null {
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    const o = JSON.parse(m[0]) as { tier?: unknown; reason?: unknown };
    if (typeof o.tier !== "string" || !TIERS.includes(o.tier as Tier)) return null;
    if (typeof o.reason !== "string" || !o.reason.trim() || wordCount(o.reason) > 20) return null;
    return { tier: o.tier as Tier, reason: o.reason.trim() };
  } catch {
    return null;
  }
}

/** Step 6: must-refuse is enforced in code, not left to the model. */
export function enforceRefusal(r: Repo, v: Verdict): Verdict {
  if (v.tier !== "private" && CLIENT_REF.test(repoText(r))) return { tier: "private", reason: "Text reads like client or internal work." };
  return v;
}

const userMessage = (r: Repo): string =>
  JSON.stringify({ name: r.name, description: r.description, languages: r.languages, stars: r.stars, last_push: r.pushed_at, readme_head: r.readme_head });

export const cacheKey = (r: Repo, model: string): string => createHash("sha256").update(`${PROMPT_VERSION}\n${model}\n${userMessage(r)}`).digest("hex");

async function post(fetchFn: FetchFn, url: string, headers: Record<string, string>, body: unknown): Promise<unknown> {
  let res: Response;
  try {
    res = await fetchFn(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
  } catch (e) {
    throw new UpstreamError(`model call failed: ${(e as Error).message}`);
  }
  if (!res.ok) throw new UpstreamError(`model call failed: HTTP ${res.status}`);
  return res.json();
}

export async function askModel(engine: Engine, model: string, r: Repo, fetchFn: FetchFn, env: NodeJS.ProcessEnv): Promise<string> {
  if (engine === "ollama") {
    const out = (await post(fetchFn, `${OLLAMA_URL}/api/chat`, {}, {
      model, stream: false, format: "json", keep_alive: "10m", options: { temperature: 0 },
      messages: [{ role: "system", content: SYSTEM_PROMPT }, { role: "user", content: userMessage(r) }],
    })) as { message?: { content?: string } };
    return out.message?.content ?? "";
  }
  const out = (await post(fetchFn, "https://api.anthropic.com/v1/messages", { "x-api-key": env.ANTHROPIC_API_KEY ?? "", "anthropic-version": "2023-06-01" }, {
    model, max_tokens: 200, system: SYSTEM_PROMPT, messages: [{ role: "user", content: userMessage(r) }],
  })) as { content?: { type: string; text?: string }[] };
  return (out.content ?? []).map((b) => b.text ?? "").join("");
}

export async function pickEngine(pref: string, fetchFn: FetchFn, env: NodeJS.ProcessEnv): Promise<Engine | null> {
  const ollamaUp = async (): Promise<boolean> => {
    try {
      return (await fetchFn(`${OLLAMA_URL}/api/tags`, { signal: AbortSignal.timeout(500) })).ok;
    } catch {
      return false;
    }
  };
  if (pref === "rules") return "rules";
  if (pref === "ollama") return (await ollamaUp()) ? "ollama" : null;
  if (pref === "haiku") return env.ANTHROPIC_API_KEY ? "haiku" : null;
  if (pref !== "auto") throw new UserError(`unknown --engine: ${pref}`);
  if (await ollamaUp()) return "ollama";
  return env.ANTHROPIC_API_KEY ? "haiku" : null;
}

export async function classify(
  root: string,
  repos: Repo[],
  terms: string[],
  opts: { engine?: string; fetchFn?: FetchFn; env?: NodeJS.ProcessEnv; cache?: boolean } = {},
): Promise<ClassifyResult> {
  const fetchFn = opts.fetchFn ?? fetch;
  const env = opts.env ?? process.env;
  const rows: TierRow[] = [];
  const pending: Repo[] = [];
  for (const r of repos) {
    const v = ruleTier(r, terms);
    if (v) rows.push(row(r, v, "rule"));
    else pending.push(r);
  }
  const engine = await pickEngine(opts.engine ?? "auto", fetchFn, env);
  if (engine === null) {
    throw new UpstreamError(
      `classify: ${pending.length} repo(s) need a model and none is available. Start Ollama, set ANTHROPIC_API_KEY, or pass --engine rules to tier only what the rules can.`,
    );
  }
  if (engine === "rules") return { rows, unclassified: pending.map((r) => r.name), engine, cache_hits: 0, model_calls: 0 };

  const model = engine === "ollama" ? (env.DIST_OLLAMA_MODEL ?? "llama3.2") : HAIKU_MODEL;
  const cacheDir = join(root, ".dist", "cache", "classify");
  const useCache = opts.cache !== false;
  if (useCache) mkdirSync(cacheDir, { recursive: true });
  const unclassified: string[] = [];
  let cache_hits = 0;
  let model_calls = 0;
  for (const r of pending) {
    const file = join(cacheDir, `${cacheKey(r, model)}.json`);
    let v: Verdict | null = useCache && existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Verdict) : null;
    if (v) cache_hits++;
    for (let attempt = 0; !v && attempt < 2; attempt++) {
      model_calls++;
      v = parseVerdict(await askModel(engine, model, r, fetchFn, env));
    }
    if (!v) {
      log(`classify: ${r.name}: the model did not return a valid answer twice; left unclassified.`);
      unclassified.push(r.name);
      continue;
    }
    if (useCache) writeFileSync(file, JSON.stringify(v));
    rows.push(row(r, enforceRefusal(r, v), "model"));
  }
  return { rows, unclassified, engine, cache_hits, model_calls };
}
