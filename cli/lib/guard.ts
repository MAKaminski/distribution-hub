// IN.guard.check — denylist scan. The term list never lives in the repo: it comes from
// DIST_DENYLIST (CI / Vercel secret) or the gitignored config/denylist.txt. No list = fail closed.
// Findings name the file, line and a term number. The term itself is never printed.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { UpstreamError, UserError } from "./io.ts";

export type Finding = { where: string; line: number; term: string };

const SKIP_DIRS = new Set(["node_modules", ".git", ".astro", ".dist", ".vercel"]);
const MAX_BYTES = 2 * 1024 * 1024;

export const norm = (s: string): string => s.normalize("NFKC").toLowerCase();
/** Letters and digits only, so "Foo-Bar", "foo_bar" and "FooBar" all collapse to "foobar". */
export const squash = (s: string): string => norm(s).replace(/[^\p{L}\p{N}]+/gu, "");

export function parseTerms(raw: string): string[] {
  return raw
    .split(/[\n,]/)
    .map((t) => t.trim())
    .filter((t) => t && !t.startsWith("#"));
}

export function loadTerms(root: string, env: NodeJS.ProcessEnv = process.env): string[] {
  const file = join(root, "config", "denylist.txt");
  const raw = env.DIST_DENYLIST ?? (existsSync(file) ? readFileSync(file, "utf8") : undefined);
  const terms = raw === undefined ? [] : parseTerms(raw);
  if (terms.length === 0) {
    throw new UpstreamError(
      "guard: no denylist. Set DIST_DENYLIST or create config/denylist.txt (one name per line; the file is gitignored). Refusing to pass without one.",
    );
  }
  return terms;
}

export function scanText(text: string, terms: string[], where: string): Finding[] {
  const findings: Finding[] = [];
  const needles = terms.map((t) => ({ plain: norm(t), tight: squash(t) }));
  text.split("\n").forEach((rawLine, i) => {
    const plain = norm(rawLine);
    const tight = squash(rawLine);
    needles.forEach((n, t) => {
      // The squashed pass is skipped for very short terms, which would match inside ordinary words.
      if (plain.includes(n.plain) || (n.tight.length >= 5 && tight.includes(n.tight))) {
        findings.push({ where, line: i + 1, term: `term#${t + 1}` });
      }
    });
  });
  return findings;
}

function walk(path: string, out: string[]): void {
  const st = statSync(path);
  if (st.isDirectory()) {
    for (const name of readdirSync(path)) if (!SKIP_DIRS.has(name)) walk(join(path, name), out);
  } else if (st.isFile()) out.push(path);
}

function git(root: string, args: string[]): string | null {
  try {
    return execFileSync("git", ["-C", root, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 * 1024 * 1024 });
  } catch {
    return null;
  }
}

/** Default file set: everything git would publish (tracked, plus untracked files that are not ignored). */
export function defaultFiles(root: string): string[] {
  const listed = git(root, ["ls-files", "-co", "--exclude-standard", "-z"]);
  if (listed !== null) return listed.split("\0").filter(Boolean).map((f) => join(root, f)).filter((f) => existsSync(f));
  const out: string[] = [];
  walk(root, out);
  return out.filter((f) => !f.includes(`${join("config", "denylist.txt")}`) && !f.startsWith(join(root, "dist")));
}

export type GuardResult = { scanned: number; findings: Finding[] };

export function check(root: string, opts: { paths?: string[]; git?: boolean; terms?: string[] } = {}): GuardResult {
  const terms = opts.terms ?? loadTerms(root);
  const tracked = git(root, ["ls-files", "config/denylist.txt", "tiers.private.yaml"]);
  if (tracked && tracked.trim()) {
    throw new UserError(`guard: ${tracked.trim().split("\n").join(", ")} is tracked by git. Run: git rm --cached <file>`);
  }
  let files: string[];
  if (opts.paths && opts.paths.length > 0) {
    files = [];
    for (const p of opts.paths) {
      if (!existsSync(p)) throw new UserError(`guard: no such path: ${p}`);
      walk(p, files);
    }
  } else files = defaultFiles(root);

  const findings: Finding[] = [];
  for (const file of files) {
    const rel = relative(root, file) || file;
    findings.push(...scanText(rel, terms, `${rel} (path)`).map((f) => ({ ...f, line: 0 })));
    if (statSync(file).size > MAX_BYTES) continue;
    const buf = readFileSync(file);
    if (buf.includes(0)) continue; // binary
    findings.push(...scanText(buf.toString("utf8"), terms, rel));
  }
  let scanned = files.length;
  if (opts.git) {
    const history = git(root, ["log", "--all", "--format=%an%n%ae%n%cn%n%ce%n%B"]);
    const refs = git(root, ["for-each-ref", "--format=%(refname:short)"]);
    if (history !== null) findings.push(...scanText(history, terms, "git history (messages and authors)")), scanned++;
    if (refs !== null) findings.push(...scanText(refs, terms, "git refs (branches and tags)")), scanned++;
  }
  return { scanned, findings };
}
