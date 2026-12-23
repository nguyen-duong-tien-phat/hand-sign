// Called by train.py: the TS forward pass must match sklearn before a model is written.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { forward, type Model } from "../lib/classify.ts";
import { features, type Hand } from "../lib/features.ts";

type Case = { width: number; height: number; hand: Hand; p: number[] };
const { model, frames }: { model: Model; frames: Case[] } = JSON.parse(readFileSync(process.argv[2], "utf8"));

let worst = 0;
for (const f of frames) {
  const p = forward(model.layers, features(f.hand, model.input, f.width, f.height)!);
  assert.equal(p.length, f.p.length);
  p.forEach((v, i) => (worst = Math.max(worst, Math.abs(v - f.p[i]))));
}
assert.ok(worst < 1e-4, `TS and Python differ by ${worst}`);
console.log(`parity: ${frames.length} frames, max difference ${worst.toExponential(1)}`);
