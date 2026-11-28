// A1: the guard fails on a planted banned name and passes on a clean tree.
// The banned word is assembled at runtime so this file never contains it.
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { check, loadTerms, scanText } from "../cli/lib/guard.ts";

const WORD = "S" + [..."suiri"].reverse().join("");
const TWO = ["trans", "parent"].join("") + " " + ["main", "tenance"].join("");
const terms = [WORD.toLowerCase(), TWO];

function tree(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "guard-"));
  for (const [name, body] of Object.entries(files)) {
    mkdirSync(join(dir, name, ".."), { recursive: true });
    writeFileSync(join(dir, name), body);
  }
  return dir;
}

test("clean tree passes", () => {
  const dir = tree({ "index.html": "<h1>Fraud scoring on a public dataset</h1>", "drafts/post.md": "Built a thing. Learned a thing." });
  assert.equal(check(dir, { terms }).findings.length, 0);
});

test("planted name fails, in any case", () => {
  for (const variant of [WORD, WORD.toUpperCase(), WORD.toLowerCase(), `${WORD} AI`, `${WORD}AI`]) {
    const dir = tree({ "site/index.html": `<p>Shipped agents at ${variant}.</p>` });
    const res = check(dir, { terms });
    assert.ok(res.findings.length > 0, `missed: ${variant.length} chars`);
    assert.equal(res.findings[0].line, 1);
    assert.ok(!JSON.stringify(res).toLowerCase().includes(WORD.toLowerCase()), "the finding must not echo the term");
  }
});

test("two-word names match hyphenated, joined and camel-cased", () => {
  const [a, b] = TWO.split(" ");
  const cap = (s: string): string => s[0].toUpperCase() + s.slice(1);
  for (const variant of [`${a}-${b}`, `${a}_${b}`, `${a}${b}`, `${cap(a)}${cap(b)}`, `${a.toUpperCase()}  ${b.toUpperCase()}`.replace("  ", " ")]) {
    assert.ok(scanText(`see ${variant} repo`, terms, "x").length > 0, "missed a spelling variant");
  }
});

test("a banned name in a file path is a finding", () => {
  const dir = tree({ [`notes/${WORD.toLowerCase()}-plan.md`]: "nothing here" });
  assert.ok(check(dir, { terms }).findings.some((f) => f.where.endsWith("(path)")));
});

test("fails closed with no denylist", () => {
  const dir = tree({ "a.txt": "hello" });
  assert.throws(() => loadTerms(dir, {}), /no denylist/);
  assert.throws(() => loadTerms(dir, { DIST_DENYLIST: " \n# only a comment" }), /no denylist/);
  assert.deepEqual(loadTerms(dir, { DIST_DENYLIST: "alpha, beta gamma" }), ["alpha", "beta gamma"]);
});
