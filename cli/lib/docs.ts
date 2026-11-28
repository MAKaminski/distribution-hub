// IN.docs.build — renders the generated blocks of ARCHITECTURE.md from the two registries.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { UserError } from "./io.ts";
import { loadCommands, loadProcesses, usage } from "./registry.ts";

const esc = (s: string): string => String(s).replace(/\|/g, "\\|");
const md = (head: string[], rows: string[][]): string =>
  [`| ${head.join(" | ")} |`, `|${head.map(() => "---").join("|")}|`, ...rows.map((r) => `| ${r.map(esc).join(" | ")} |`)].join("\n");

export function renderBlocks(root: string): Record<string, string> {
  const reg = loadCommands(root);
  const p = loadProcesses(root);
  const commands = md(
    ["Command", "Flags", "Does", "Returns (`--json`)", "Calls", "Process", "Rung"],
    reg.commands.map((c) => [`\`${usage(c, reg.tool)}\``, c.flags.map((f) => `\`--${f.name}\``).join(" ") || "none", c.summary, `\`${c.returns}\``, c.calls, c.process, c.rung]),
  );
  const cards = p.processes
    .map((x) =>
      [
        `#### ${x.id}`,
        "",
        md(["Field", "Value"], [
          ["Layer / rung", `${x.layer} · ${x.rung}`],
          ["Trigger", x.trigger],
          ["Input", x.input],
          ["Processing", x.steps.map((s, i) => `${i + 1}. **${s.kind}**: ${s.does}`).join("<br>")],
          ["Output", x.output],
          ["Fails as", x.fails_as.join("<br>")],
          ["Accept", x.accept],
          ["Budget", x.budget],
        ]),
      ].join("\n"),
    )
    .join("\n\n");
  const states = md(
    ["Component", "Holds", "Lives in", "States", "Invariants", "Read by", "Written by"],
    p.states.map((s) => [s.component, s.holds, s.lives_in, s.states, s.invariants, s.read_by.join(", ") || "none", s.written_by.join(", ") || "owner, by hand"]),
  );
  const interactions = md(["From", "To", "Via", "Sync", "Payload", "Timeout / retry / fallback"], p.interactions.map((i) => [i.from, i.to, i.via, i.sync, i.payload, i.timeout]));
  const traces = md(["ID", "Use case", "Actor", "Trigger", "Processes, in order", "End state"], p.traces.map((t) => [t.id, t.use_case, t.actor, t.trigger, t.processes.join(" → "), t.end_state]));
  return { commands, processes: cards, states, interactions, traces };
}

export function buildDocs(root: string, check: boolean): { changed: string[] } {
  const file = join(root, "ARCHITECTURE.md");
  let text = readFileSync(file, "utf8");
  const changed: string[] = [];
  for (const [name, body] of Object.entries(renderBlocks(root))) {
    const open = `<!-- gen:${name} -->`;
    const close = `<!-- /gen:${name} -->`;
    const a = text.indexOf(open);
    const b = text.indexOf(close);
    if (a < 0 || b < a) throw new UserError(`docs: ARCHITECTURE.md has no ${open} ... ${close} block`);
    const next = `${open}\n${body}\n`;
    if (text.slice(a, b) !== next) {
      changed.push(name);
      text = text.slice(0, a) + next + text.slice(b);
    }
  }
  if (check && changed.length) throw new UserError(`docs: ARCHITECTURE.md has drifted from the registries (${changed.join(", ")}). Run: dist docs build`);
  if (!check && changed.length) writeFileSync(file, text);
  return { changed };
}
