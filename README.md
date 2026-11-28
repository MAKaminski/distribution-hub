# Distribution Hub

## Launch

```bash
pnpm i && pnpm dev
```

Opens the site at http://localhost:4321. The CLI needs no build step:

```bash
pnpm dist --help
```

## What it is

A static personal site plus a small CLI, `dist`, that sorts GitHub repos into three tiers
(flagship, lab, private), builds the site's data from those tiers, and checks that nothing
headed for publication contains a name on a private denylist.

Nothing here changes a GitHub repo or posts anywhere on its own. `dist repos apply` prints a
plan; applying it is a later step that needs an explicit `--yes`.

## First run on your machine

```bash
gh auth status
```

```bash
pnpm dist repos list
```

```bash
pnpm dist repos classify --write
```

```bash
pnpm dist repos apply --dry-run
```

```bash
pnpm dist site build && pnpm dist profile build
```

`classify` uses a local Ollama model when one is running, otherwise the Anthropic API when
`ANTHROPIC_API_KEY` is set in your shell. With neither it stops and tells you; `--engine rules`
tiers only what the rules can decide.

## The denylist

Create `config/denylist.txt` (one name per line). It is gitignored and must stay that way.
Set the same names, comma-separated, as the `DIST_DENYLIST` secret in GitHub Actions and as an
environment variable in Vercel. With no list the guard exits 2 rather than passing.

`pnpm i` installs git hooks that run the guard before each commit, on each commit message, and
before each push.

## Fixture data

Until the first real inventory, `tiers.yaml`, `src/data/site.json` and `content/flagship.yaml`
hold synthetic repos and placeholder numbers. A production build on fixture data is refused.

## More

`ARCHITECTURE.md` has the interface contract, process cards, diagrams and budgets.
`commands.yaml` and `processes.yaml` are the two registries everything is generated from.
