// The ONLY GitHub access in the MVP. Read-only by construction: it can send one thing, a
// GraphQL query, and it rejects any document containing a mutation. There is no generic
// `gh api` passthrough, so no flag can turn a read into a write. The token stays inside `gh`.
import { execFile } from "node:child_process";
import { UpstreamError, UserError } from "./io.ts";

export type Runner = (args: string[]) => Promise<string>;

export const ghRunner: Runner = (args) =>
  new Promise((resolve, reject) => {
    execFile("gh", args, { encoding: "utf8", timeout: 20_000, maxBuffer: 64 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) reject(new UpstreamError(`gh failed: ${(stderr || err.message).trim().split("\n")[0]}. Check 'gh auth status'.`));
      else resolve(stdout);
    });
  });

export function assertQueryOnly(query: string): void {
  const stripped = query.replace(/#[^\n]*/g, "").replace(/"(?:[^"\\]|\\.)*"/g, '""');
  if (/\b(mutation|subscription)\b/i.test(stripped)) throw new UserError("gh-read: only GraphQL queries are allowed here.");
}

export async function ghQuery<T>(query: string, vars: Record<string, string> = {}, run: Runner = ghRunner): Promise<T> {
  assertQueryOnly(query);
  const args = ["api", "graphql", "-f", `query=${query}`];
  for (const [k, v] of Object.entries(vars)) args.push("-f", `${k}=${v}`);
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const parsed = JSON.parse(await run(args)) as { data?: T; errors?: { message: string }[] };
      if (parsed.errors?.length) throw new UpstreamError(`GitHub: ${parsed.errors[0].message}`);
      if (!parsed.data) throw new UpstreamError("GitHub returned no data.");
      return parsed.data;
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
    }
  }
  throw lastErr;
}
