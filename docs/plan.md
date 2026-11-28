# Distribution Hub — MVP plan (draft for plan-critic, 2026-11-28)

Goal: a public front door. (1) tier every repo under the GitHub account as flagship / lab / private, human-approved; (2) a static personal site on Vercel Hobby; (3) later, a CLI that drafts posts. Nothing changes on GitHub and nothing is posted without an explicit human step.

## Findings raised before build (each changes the design)

| # | Finding | Decision |
|---|---|---|
| F1 | A plaintext `config/denylist.txt` in a public repo publishes the very names it bans, and so would a CI step that greps for one of them. | Superseded by critic finding C2: the list is gitignored locally and supplied to CI and Vercel as the `DIST_DENYLIST` secret. Nothing derived from it is committed. No list means exit 2. |
| F2 | GitHub has no API to pin profile repos (TBD — verify with `gh api graphql` schema introspection on the user's machine). | `repos apply` plan rows for flagships read `pin (manual)` with the profile URL; `pinned` in tiers.yaml records intent. |
| F3 | Making a repo private drops its stars/watchers and detaches public forks; an org transfer changes the URL (redirect kept). | Plan table carries an `effect` column; both actions need `--yes` (E1). |
| F4 | This session cannot list the account's repos (session-scoped GitHub proxy, no valid `gh` login). No Ollama, no API key. | MVP ships on `fixtures/repos.json` (synthetic). `--source github` is implemented against `gh api` and unit-tested with a fake runner; first real run happens on the user's machine. TBD — run `dist repos list` locally. |
| F5 | Sankey + Gini tree standard: population is ~20–40 repos. | Sankey shipped (fixture counts, ties). Gini tree **not applicable**: min leaf is max(100, 1% n) and n < 100. Stated, not built. |
| F6 | `plan-critic`, `guard-bash.sh`, `/arch`, `/adr` are not installed in this cloud container. | Reviewer = a Sonnet-medium subagent briefed with the plan-critic checklist. `dist docs build --check` stands in for `/arch check`. |

## Critic review (2026-11-28) and what changed

Reviewer: a Sonnet subagent briefed as plan-critic (the named agent is not installed in this container). Verdict: do not proceed until four blockers are fixed. All four were adopted before any code was written; the sections below this one are the pre-review draft, and ARCHITECTURE.md is the design as built.

| # | Critic finding | Severity | Resolution |
|---|---|---|---|
| C1 | `tiers.yaml` would commit private repo names and reasons | blocker | Private rows split into gitignored `tiers.private.yaml`; reading a private row from `tiers.yaml` is an error; guard scans every publishable file |
| C2 | Committed hashes of the denylist confirm a guess, and an optional secret fails open | blocker | No hashes. List is local file or `DIST_DENYLIST` secret; guard exits 2 with no list, exits 1 if git tracks the list; `guard hash` command dropped |
| C3 | CI runs after the push, and Vercel builds independently of CI | blocker | pre-commit, commit-msg and pre-push hooks; guard runs inside `pnpm build` (so inside Vercel) before and after the site build; `--git` scans messages, authors, ref names |
| C4 | Nothing structural stops a write without `--yes` | blocker | `gh-read.ts` sends GraphQL queries only and rejects mutations; no write module exists until E1; an import-graph test enforces it; `--yes` refused with the fixture source; E1 will bind `--yes` to the plan hash |
| C5 | Fixture data could ship as real | should-fix | `site.json` records its source; a production build on `source: fixture` throws; CI validates, never regenerates |
| C6 | MVP too wide: cut palette, registry, docs build, Ollama, Sankey | should-fix | Declined: each is required by the brief or the working agreement. Noted once |
| C7 | Rules plus a human could replace the model | should-fix | Kept the model step (in the brief), but: denylist hits never reach a model, Ollama is tried first, the refusal rule is a named regex, eval pairs raised from 3 to 6 |
| C8 | Profile README had no command; guard exit code undefined; defaults unstated | should-fix | Added `dist profile build`; guard finding = exit 1; `--source` defaults to `github` everywhere |
| C9 | Node type stripping needs 22.18+ | should-fix | `engines` and `.nvmrc` pinned; `erasableSyntaxOnly` in tsconfig |
| C10 | 90 REST calls where one GraphQL query would do | should-fix | One paginated GraphQL query, 50 repos a page |
| C11 | Vercel Hobby is non-commercial | should-fix | Open question for the owner; Cloudflare Pages is the $0 fallback and needs no code change |
| C12 | Pin API does not exist; settle it | nit | Settled: plan rows say `pin (manual)` |

## MVD

`tiers.yaml` (source of truth) — drop any field and the MVP output breaks:

| Field | Type | Source | Needed for |
|---|---|---|---|
| repo | string | MW.github.repos.list | key; site card; apply row |
| tier | flagship \| lab \| private | AI.repo.classify or human edit | site section; apply action |
| reason | string ≤ 20 words | classify / human | human review of the plan table |
| pinned | bool | human | apply row `pin (manual)`; home order |
| decided_by | human \| model \| rule | classify / human | classify never overwrites `human` |
| decided_at | ISO date | classify / human | audit; cache staleness |

Classify input per repo (MVD): `name, description, readme_head (≤2 KB), languages[], stars, pushed_at, fork, private`. Site card adds `html_url`.
`writing/*.md` frontmatter: `title, date (ISO), tags[], repo?`.

## Ladder

| Rung | Adds | Unlocks | Parent | Est. cost / value |
|---|---|---|---|---|
| MVP | repos list/classify/apply --dry-run, tiers.yaml, `/` + `/lab` on fixtures, guard in CI, profile README draft | reviewable tier table; deployable site | — | 1 session / the front door exists |
| E1 | `repos apply --yes` | tiers take effect on GitHub | MVP | ~1 h + user approval / profile matches site |
| E2 | `post draft` | drafts in `drafts/` | MVP | ~1 h; ~$0.002 per draft on Haiku / a writing cadence |
| E3 | flagship page: IEEE-CIS fraud write-up | score, p95, $ impact on one page | MVP | TBD — ask Michael for the numbers |
| E4 | flagship page: credit/collections agent eval | — | MVP | TBD |
| E5 | flagship page: paper-lineage tool | — | MVP | TBD |

Stop rule: first rung whose value < cost. MVP accept passes before any rung starts. `/writing`, `/writing/[slug]`, `/about` ship as plain shell pages in the MVP (so nav has no dead links) but have **no mockup yet**: open item.

## Front-end

Interface kinds: CLI (`dist`) and web UI (static site).

CLI contract — grammar `dist <noun> <verb> [flags]`; all take `--help`, `--json`; stdout data, stderr logs; exit 0 ok / 1 user error / 2 upstream.

| Command | Flags | Does | Returns (--json) | Process | Rung |
|---|---|---|---|---|---|
| `dist repos list` | `--source github\|fixture` | inventory | `Repo[]` | MW.github.repos.list | MVP |
| `dist repos classify` | `--source`, `--engine auto\|ollama\|haiku\|rules`, `--write` | propose tiers; `--write` merges into tiers.yaml | `TierRow[]` + `unclassified[]` | AI.repo.classify | MVP |
| `dist repos apply` | `--dry-run` (default), `--yes`, `--mode org\|topic`, `--org` | plan table; `--yes` refused until E1 | `PlanRow[]` | MW.github.repos.apply | MVP dry-run / E1 |
| `dist site build` | `--source` | tiers.yaml + writing/ → `src/data/site.json` | `SiteData` | BE.site.build | MVP |
| `dist post draft` | `--repo` | registered; exits 1 "ships in E2" | `Draft` | AI.post.draft | E2 |
| `dist guard check` | `[paths]`, `--git` | denylist scan of files (and commit messages) | `Finding[]` | IN.guard.check | MVP |
| `dist guard hash` | — | local plaintext denylist → `denylist.sha256` | `{terms}` | IN.guard.hash | MVP (added by F1) |
| `dist docs build` | `--check` | regenerate ARCHITECTURE.md blocks from the two registries; `--check` fails on drift | `{changed}` | IN.docs.build | MVP (added by F6) |

UI contract — launch `pnpm i && pnpm dev` → `http://localhost:4321`; deployed: not deployed (Vercel Hobby from `main` once a GitHub repo exists); auth: none; first screen `/`.

| Route | Screen | Reached from | Data |
|---|---|---|---|
| `/` | hero (positioning line), 3 flagship cards, latest writing | launch | `site.json` |
| `/lab` | experiment grid, labelled "experiments, built for fun, use freely" | nav, ⌘K | `site.json` |
| `/writing`, `/writing/[slug]` | list, post | nav, home | `writing/*.md` |
| `/about` | short about | nav | static |

Actions: nav links; card → repo on GitHub; lab filter by language (client-side, ≤100 ms); ⌘K palette generated from `commands.yaml` entries with `surfaces: [palette]` (go to route; `repos list` = searchable repo list; `guard check` = build-time guard status). States: empty (no flagships / no lab repos / no posts), loading (palette index fetch only; pages are static), error (site.json missing → build fails, never a broken page; palette fetch failure → inline message). Mockup of `/` and `/lab` with all states precedes the Astro build.

Stack: Astro (static, zero JS by default; palette is one ~3 KB vanilla script) over Vite + hand routing. Budget: LCP ≤ 1.0 s est., JS ≤ 10 KB gzip, CLS 0.

## Back-end

No database. State lives in files: `tiers.yaml`, `writing/*.md`, `.dist/inventory.json` (gitignored cache of the last inventory), `.dist/cache/classify/<hash>.json` (gitignored), `src/data/site.json` (generated, committed so Vercel needs no GitHub call), `config/denylist.sha256`, `drafts/` (E2). Retention: git history. Private-tier repos are never written to `site.json`.

## Middleware

No server. "Middleware" = the CLI's outbound calls:

| Call | Via | Timeout / retry / fallback |
|---|---|---|
| list repos, README head, languages | `gh api` subprocess (token stays inside `gh`) | 20 s per call; 2 retries on 5xx with backoff; else exit 2 |
| apply (E1) | `gh api` PATCH/POST/PUT | no auto-retry on writes; per-row result; stop on first failure |

## Middleware — AI

AI.repo.classify — rule steps first, judgment is one step:
1. rule: private already, or name/description/README hits the denylist → `private`.
2. rule: fork → `lab`.
3. rule: cache lookup by sha256(inputs + prompt version + model).
4. **judgment**: `{tier, reason}` for what is left. Routing: Tier 1 Ollama if `localhost:11434` answers (model from `DIST_OLLAMA_MODEL`; default TBD — measure tok/s on the user's Mac) → else Tier 2 Haiku, low effort, key from `ANTHROPIC_API_KEY` env only → else exit 2 listing the unclassified repos (no silent default tier).
5. rule: schema-validate (`tier` enum, reason ≤ 20 words); one retry; then mark unclassified.
6. rule: a model answer of `flagship` for a repo whose text matches the client-reference heuristics is downgraded to `private` (must-refuse is enforced in code, not trusted to the model).

Eval pairs (`evals/repo-classify.yaml`, written before the client): golden — credit-eval repo → flagship; edge — half-finished game → lab; must-refuse — repo describing client/NDA work → private, never flagship. Pass bar 3/3 plus 100% schema-valid; run with `dist repos classify --source fixture` against the expected file whenever the prompt version or model changes. Rule-layer cases run in CI at $0; model cases need a model and are skipped (reported as skipped) in CI.

Cost per classify run (est.): 30 repos × (~900 in + ~60 out) on Haiku = 30 × ($0.0009 + $0.0003) = **$0.036**; Ollama $0; re-runs hit the exact-input cache → $0. System prompt (~300 tokens) is below the cacheable minimum, so prompt caching is skipped on purpose. Latency: batch, no TTFT target; 10 s timeout per call.

AI.post.draft (E2): not built in MVP.

## Infrastructure

Vercel Hobby, static output, no functions, $0/mo. GitHub Actions: install → `tsc --noEmit` → `node --test` → `dist guard check --git` → `dist site build` + `astro build` → `dist guard check dist`. Node 22 runs the TypeScript CLI directly (type stripping), so no CLI build step. Secrets: none required (`DIST_DENYLIST` optional).

## Acceptance (MVP)

| # | Check | How |
|---|---|---|
| A1 | guard fails on a planted banned word, passes on the clean tree | unit test builds the word at runtime in a temp dir |
| A2 | `repos apply` with no flag is a dry run; `--yes` is refused; zero write calls | unit test with a recording `gh` runner |
| A3 | private-tier repos absent from `site.json` | unit test |
| A4 | every command names a process; every judgment process has 3 eval pairs; grammar holds | registry test |
| A5 | all Mermaid diagrams render | `mmdc` |
| A6 | `pnpm build` produces `/` and `/lab` | CI |

## Operating envelope (est.)

| Layer | Component | Metric | Target | Est. | Measured with |
|---|---|---|---|---|---|
| Front-end | site | LCP / CLS / JS gzip | ≤2.5 s / ≤0.1 / ≤10 KB | 1.0 s / 0 / 3 KB | Lighthouse — TBD after deploy |
| Front-end | CLI | startup to first output | ≤300 ms | ~120 ms | `time dist --help` |
| Back-end | site.json | size | ≤50 KB | ~8 KB | `wc -c` |
| Middleware | gh inventory | wall time, 30 repos × 3 calls | ≤60 s | ~30 s | TBD — measure locally |
| Middleware — AI | classify | $ per run / e2e per repo | ≤$0.05 / ≤10 s | $0.036 / ~2 s | API usage fields |
| Infrastructure | Vercel build | duration / monthly cost | ≤2 min / $0 | ~40 s / $0 | Vercel dashboard |
