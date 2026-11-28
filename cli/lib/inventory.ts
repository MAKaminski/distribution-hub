// MW.github.repos.list — the repo inventory, live from GitHub or from the synthetic fixture.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ghQuery, type Runner } from "./gh-read.ts";
import { UserError, today } from "./io.ts";

export type Repo = {
  name: string;
  description: string;
  readme_head: string;
  languages: string[];
  stars: number;
  pushed_at: string;
  fork: boolean;
  private: boolean;
  archived: boolean;
  topics: string[];
  html_url: string;
};
export type Source = "github" | "fixture";
export type Inventory = { source: Source; fetched_at: string; repos: Repo[] };

const QUERY = `query($cursor: String) {
  viewer {
    repositories(first: 50, after: $cursor, ownerAffiliations: OWNER, orderBy: {field: PUSHED_AT, direction: DESC}) {
      pageInfo { hasNextPage endCursor }
      nodes {
        name description isFork isPrivate isArchived stargazerCount pushedAt url
        languages(first: 5, orderBy: {field: SIZE, direction: DESC}) { nodes { name } }
        repositoryTopics(first: 10) { nodes { topic { name } } }
        readme: object(expression: "HEAD:README.md") { ... on Blob { text } }
      }
    }
  }
}`;

type Node = {
  name: string;
  description: string | null;
  isFork: boolean;
  isPrivate: boolean;
  isArchived: boolean;
  stargazerCount: number;
  pushedAt: string | null;
  url: string;
  languages: { nodes: { name: string }[] };
  repositoryTopics: { nodes: { topic: { name: string } }[] };
  readme: { text?: string } | null;
};
type Page = { viewer: { repositories: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: Node[] } } };

export const toRepo = (n: Node): Repo => ({
  name: n.name,
  description: n.description ?? "",
  readme_head: (n.readme?.text ?? "").slice(0, 2048),
  languages: n.languages.nodes.map((l) => l.name),
  stars: n.stargazerCount,
  pushed_at: (n.pushedAt ?? "").slice(0, 10),
  fork: n.isFork,
  private: n.isPrivate,
  archived: n.isArchived,
  topics: n.repositoryTopics.nodes.map((t) => t.topic.name),
  html_url: n.url,
});

export async function listRepos(root: string, source: Source, run?: Runner): Promise<Inventory> {
  if (source === "fixture") {
    const repos = JSON.parse(readFileSync(join(root, "fixtures", "repos.json"), "utf8")) as Repo[];
    return { source, fetched_at: "2026-11-28", repos };
  }
  if (source !== "github") throw new UserError(`unknown --source: ${source}`);
  const repos: Repo[] = [];
  let cursor: string | null = null;
  do {
    const page: Page = await ghQuery<Page>(QUERY, cursor ? { cursor } : {}, run);
    repos.push(...page.viewer.repositories.nodes.map(toRepo));
    cursor = page.viewer.repositories.pageInfo.hasNextPage ? page.viewer.repositories.pageInfo.endCursor : null;
  } while (cursor);
  const inv: Inventory = { source, fetched_at: today(), repos };
  mkdirSync(join(root, ".dist"), { recursive: true });
  writeFileSync(join(root, ".dist", "inventory.json"), JSON.stringify(inv, null, 2));
  return inv;
}

/** Reuse the last live inventory when it exists, so classify/apply/site build do not refetch. */
export async function loadInventory(root: string, source: Source, run?: Runner): Promise<Inventory> {
  const cached = join(root, ".dist", "inventory.json");
  if (source === "github" && existsSync(cached)) return JSON.parse(readFileSync(cached, "utf8")) as Inventory;
  return listRepos(root, source, run);
}
