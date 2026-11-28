// Loads commands.yaml and processes.yaml. --help text is generated here, never hand-written.
import { join } from "node:path";
import { readYaml } from "./io.ts";

export type Flag = { name: string; type: "string" | "boolean"; choices?: string[]; default?: string; help: string };
export type Command = { id: string; summary: string; args?: string; flags: Flag[]; returns: string; calls: string; process: string; rung: string; readonly: boolean; surfaces: string[] };
export type Commands = { tool: string; exit_codes: Record<string, string>; commands: Command[]; palette_nav: { label: string; route: string }[] };

export type Step = { kind: "rule" | "judgment" | "human"; does: string };
export type Process = {
  id: string; layer: string; rung: string; trigger: string; input: string; steps: Step[]; output: string;
  fails_as: string[]; accept: string; budget: string; evals?: string;
};
export type StateCard = { component: string; holds: string; lives_in: string; states: string; invariants: string; read_by: string[]; written_by: string[] };
export type Interaction = { from: string; to: string; via: string; sync: string; payload: string; timeout: string };
export type Trace = { id: string; use_case: string; actor: string; trigger: string; processes: string[]; end_state: string };
export type Processes = { processes: Process[]; states: StateCard[]; interactions: Interaction[]; traces: Trace[] };

export const loadCommands = (root: string): Commands => readYaml<Commands>(join(root, "commands.yaml"));
export const loadProcesses = (root: string): Processes => readYaml<Processes>(join(root, "processes.yaml"));

export const usage = (c: Command, tool: string): string => `${tool} ${c.id.replace(".", " ")}${c.args ? " " + c.args : ""}`;

export function helpAll(reg: Commands): string {
  const w = Math.max(...reg.commands.map((c) => usage(c, reg.tool).length));
  return [
    `${reg.tool} <noun> <verb> [flags]`,
    "",
    ...reg.commands.map((c) => `  ${usage(c, reg.tool).padEnd(w)}  ${c.summary}${c.rung === "MVP" ? "" : ` [${c.rung}]`}`),
    "",
    "Every command takes --help and --json. Data goes to stdout, logs to stderr.",
    `Exit codes: ${Object.entries(reg.exit_codes).map(([k, v]) => `${k} ${v}`).join(" · ")}`,
  ].join("\n");
}

export function helpOne(c: Command, reg: Commands): string {
  const flags: Flag[] = [...c.flags, { name: "json", type: "boolean", help: "machine-readable output" }, { name: "help", type: "boolean", help: "show this help" }];
  const label = (f: Flag): string => `--${f.name}${f.type === "string" ? ` <${f.choices ? f.choices.join("|") : "value"}>` : ""}`;
  const w = Math.max(...flags.map((f) => label(f).length));
  return [
    usage(c, reg.tool) + " [flags]",
    "",
    c.summary,
    "",
    ...flags.map((f) => `  ${label(f).padEnd(w)}  ${f.help}${f.default ? ` (default: ${f.default})` : ""}`),
    "",
    `Returns (--json): ${c.returns}`,
    `Process: ${c.process} · Rung: ${c.rung}`,
  ].join("\n");
}
