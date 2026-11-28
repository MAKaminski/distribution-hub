// BE.site.build and BE.profile.build — rule steps only. Private-tier repos never reach an output file.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import type { Inventory } from "./inventory.ts";
import { UserError, readYamlIfExists } from "./io.ts";
import { loadCommands } from "./registry.ts";
import type { TierRow } from "./tiers.ts";

export const POSITIONING =
  "Product and engineering leader who ships LLM agents inside regulated lending operations, with the evals, latency and token-cost math to prove it. 20+ years in liquidity management, underwriting, collections and servicing.";

export type Card = { name: string; title: string; description: string; language: string; pushed_at: string; stars: number; fork: boolean; html_url: string; live: string; metrics: { label: string; value: string }[] };
export type Post = { slug: string; title: string; date: string; tags: string[]; summary: string; words: number; repo?: string };
export type Contact = { github: string; linkedin: string; email: string };
export type Hero = { fixture: boolean; title: string; lines: { c: string; t: string }[] };
export type SiteData = { source: string; inventory_date: string; hero: Hero; contact: Contact; flagship: Card[]; lab: Card[]; posts: Post[] };

type Flagship = Record<string, { title?: string; live?: string; metrics?: { label: string; value: string }[] }>;

export function readPosts(root: string): Post[] {
  const dir = join(root, "writing");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .map((f): Post => {
      const raw = readFileSync(join(dir, f), "utf8");
      const m = raw.match(/^---\n([\s\S]*?)\n---/);
      if (!m) throw new UserError(`writing/${f}: missing frontmatter`);
      const fm = parse(m[1]) as { title?: unknown; date?: unknown; tags?: unknown; repo?: unknown; summary?: unknown };
      const words = raw.slice(m[0].length).trim().split(/\s+/).filter(Boolean).length;
      const date = fm.date instanceof Date ? fm.date.toISOString().slice(0, 10) : String(fm.date);
      if (typeof fm.title !== "string" || !fm.title) throw new UserError(`writing/${f}: title is required`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new UserError(`writing/${f}: date must be absolute, YYYY-MM-DD`);
      if (!Array.isArray(fm.tags)) throw new UserError(`writing/${f}: tags must be a list`);
      return { slug: f.replace(/\.md$/, ""), title: fm.title, date, tags: fm.tags.map(String), summary: typeof fm.summary === "string" ? fm.summary : "", words, ...(typeof fm.repo === "string" ? { repo: fm.repo } : {}) };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function buildSite(root: string, inv: Inventory, tiers: TierRow[]): SiteData {
  const extra = readYamlIfExists<Flagship>(join(root, "content", "flagship.yaml"), {});
  const byName = new Map(inv.repos.map((r) => [r.name, r]));
  const cards = (tier: string): Card[] =>
    tiers
      .filter((t) => t.tier === tier && t.listed !== false)
      .flatMap((t): Card[] => {
        const r = byName.get(t.repo);
        if (!r || r.private) return []; // never publish a repo that is private on GitHub, whatever its tier says
        return [{ name: r.name, title: extra[r.name]?.title ?? r.name, description: r.description, language: r.languages[0] ?? "", pushed_at: r.pushed_at, stars: r.stars, fork: r.fork, html_url: r.html_url, live: extra[r.name]?.live ?? "", metrics: extra[r.name]?.metrics ?? [] }];
      });
  const pinned = new Set(tiers.filter((t) => t.pinned).map((t) => t.repo));
  const flagship = cards("flagship").sort((a, b) => Number(pinned.has(b.name)) - Number(pinned.has(a.name)) || b.pushed_at.localeCompare(a.pushed_at));
  const lab = cards("lab").sort((a, b) => b.pushed_at.localeCompare(a.pushed_at));
  const hero = readYamlIfExists<Hero>(join(root, "content", "hero.yaml"), { fixture: false, title: "", lines: [] });
  const c = readYamlIfExists<Partial<Contact>>(join(root, "content", "contact.yaml"), {});
  const contact: Contact = { github: c.github ?? "", linkedin: c.linkedin ?? "", email: c.email ?? "" };
  return { source: inv.source, inventory_date: inv.fetched_at, hero, contact, flagship, lab, posts: readPosts(root) };
}

export function writeSite(root: string, data: SiteData): void {
  const dir = join(root, "src", "data");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "site.json"), JSON.stringify(data, null, 2) + "\n");
  const reg = loadCommands(root);
  const palette = [
    ...reg.palette_nav.map((n) => ({ label: n.label, hint: n.route, href: n.route })),
    { label: "repos list · flagship", hint: `${data.flagship.length} repos`, href: "/#flagship" },
    { label: "repos list · lab", hint: `${data.lab.length} repos`, href: "/lab" },
    { label: "guard check", hint: "passed at build", href: null },
    ...[...data.flagship, ...data.lab].map((c) => ({ label: `open ${c.name}`, hint: c.language, href: c.html_url })),
  ];
  writeFileSync(join(dir, "palette.json"), JSON.stringify(palette, null, 2) + "\n");
}

export function buildProfile(root: string, tiers: TierRow[], inv: Inventory): { path: string; flagship: number } {
  const byName = new Map(inv.repos.map((r) => [r.name, r]));
  const flagship = tiers.filter((t) => t.tier === "flagship" && t.listed !== false && byName.get(t.repo) && !byName.get(t.repo)!.private);
  const lines = [
    "<!-- Draft for the profile repo. Generated by `dist profile build`; edit freely, then copy across by hand. -->",
    "### Michael Kaminski",
    "",
    POSITIONING,
    "",
    "**Flagship work**",
    "",
    ...(flagship.length ? flagship.map((t) => `- [${t.repo}](${byName.get(t.repo)!.html_url}): ${byName.get(t.repo)!.description}`) : ["- Coming soon."]),
    "",
    "Experiments live in the lab. They are built for fun; use them freely.",
    "",
  ];
  mkdirSync(join(root, "profile"), { recursive: true });
  writeFileSync(join(root, "profile", "README.md"), lines.join("\n"));
  return { path: "profile/README.md", flagship: flagship.length };
}
