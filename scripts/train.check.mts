// Run: npm run test:train (needs uv). Whole pipeline on made-up hands: session files -> train.py -> model -> classify().
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { classify, type Model } from "../lib/classify.ts";
import type { SessionFile, Take } from "../lib/dataset.ts";
import type { Hand } from "../lib/features.ts";

let seed = 1;
const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647) * 2 - 1; // -1..1, repeatable
const points = () => Array.from({ length: 63 }, (_, i) => (i < 3 ? 0 : i === 28 ? -1 : rnd()));
const [W, H] = [1280, 720];

const signs: string[] = JSON.parse(readFileSync("data/alphabet.json", "utf8")).signs.map((s: { id: string }) => s.id);
const shapes = new Map(signs.map((s) => [s, points()]));

function hand(shape: number[]): Hand {
  const left = rnd() > 0.4;
  const size = 120 + 60 * rnd();
  const p = shape.map((v, i) => (v + 0.05 * rnd()) * (left && i % 3 === 0 ? -1 : 1));
  const [x, y] = [W / 2 + 200 * rnd(), H / 2 + 100 * rnd()];
  return { left, world: p.map((v) => v * 0.09), image: p.map((v, i) => (i % 3 === 0 ? (v * size + x) / W : i % 3 === 1 ? (v * size + y) / H : (v * size) / W)) };
}
const take = (sign: string): Take => {
  const shape = shapes.get(sign) ?? points();
  return { sign, width: W, height: H, total: 45, dropped: 0, frames: Array.from({ length: 45 }, (_, i) => ({ t: i * 66, ...hand(shape) })) };
};
const session = (n: number, count = 3): SessionFile => ({
  version: 1,
  session: { id: `s${n}`, participant: "test", date: "2026-01-01", lighting: "-", distance: "-" },
  takes: [...signs, ...Array(5).fill("other")].flatMap((s) => Array.from({ length: count }, () => take(s))),
});

const dir = mkdtempSync(join(tmpdir(), "hand-sign-"));
try {
  const save = (name: string, data: unknown) => {
    writeFileSync(join(dir, name), JSON.stringify(data));
    return join(dir, name);
  };
  const files = [1, 2, 3].map((n) => save(`s${n}.json`, session(n)));
  const final = save("final.json", session(9));
  const out = join(dir, "letters.json");
  const results = join(dir, "results.md");
  const args = (...a: string[]) => ["run", "scripts/train.py", ...a, "--out", out, "--results", results];
  execFileSync("uv", args(...files, "--final", final), { stdio: "inherit" });

  const model: Model = JSON.parse(readFileSync(out, "utf8"));
  assert.deepEqual([...model.labels].sort(), [...signs, "other"].sort());
  let right = 0;
  for (const s of signs) for (let i = 0; i < 20; i++) if (classify(model, hand(shapes.get(s)!), W, H)?.letter === s) right++;
  assert.ok(right / (signs.length * 20) > 0.95, `only ${right} right`);
  const md = readFileSync(results, "utf8");
  assert.match(md, /one signer, not tested on other people/);
  assert.match(md, /Final held-out session\n\nMacro-F1 (0\.9|1\.0)/);

  // refuses what would make the numbers dishonest or the data wrong
  const refuse = (why: RegExp, ...a: string[]) => {
    const r = spawnSync("uv", args(...a), { encoding: "utf8" });
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, why);
  };
  refuse(/at least 2 sessions/, files[0]);
  refuse(/also in the tuning files/, ...files, "--final", files[0]);
  refuse(/unknown sign/, files[0], save("bad.json", { ...session(4, 0), takes: [take("Z")] }));
  console.log("train: ok");
} finally {
  rmSync(dir, { recursive: true });
}
