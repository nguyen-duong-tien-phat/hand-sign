import { features, type Hand, type LandmarkInput } from "./features.ts";
import type { Sample } from "./compose.ts";

/** Written by scripts/train.py. `w` is [inputs][outputs]; the feature scaler is already folded into layer 0. */
export type Model = { input: LandmarkInput; labels: string[]; layers: { w: number[][]; b: number[] }[] };

/** The committed file is `null` until a model has been trained: nothing is recognised and the UI says so. */
export async function loadModel(): Promise<Model | null> {
  const res = await fetch("/models/letters.json");
  if (!res.ok) throw new Error(`letters.json: ${res.status}`);
  return res.json();
}

/** ReLU between layers, softmax at the end. Returns one probability per label. */
export function forward(layers: Model["layers"], input: number[]) {
  let x = input;
  layers.forEach(({ w, b }, l) => {
    const hidden = l < layers.length - 1;
    x = b.map((bias, j) => {
      const sum = x.reduce((acc, v, i) => acc + v * w[i][j], bias);
      return hidden ? Math.max(0, sum) : sum;
    });
  });
  const max = Math.max(...x); // keeps exp() from overflowing
  const e = x.map((v) => Math.exp(v - max));
  const total = e.reduce((a, v) => a + v, 0);
  return e.map((v) => v / total);
}

/** null means "no sign": a degenerate frame, or the `other` class won. */
export function classify(model: Model, hand: Hand, width: number, height: number): Sample | null {
  const x = features(hand, model.input, width, height);
  if (!x) return null;
  const p = forward(model.layers, x);
  const [first, second] = p.map((_, i) => i).sort((a, b) => p[b] - p[a]);
  if (model.labels[first] === "other") return null;
  return { letter: model.labels[first], similarity: p[first], second: p[second] };
}
