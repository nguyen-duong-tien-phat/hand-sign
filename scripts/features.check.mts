// Run: npm test
import assert from "node:assert/strict";
import { classify, forward, type Model } from "../lib/classify.ts";
import { COUNTDOWN_MS, record, startRecording, TAKE_MS, usable } from "../lib/dataset.ts";
import { features, normalize, type Hand } from "../lib/features.ts";

const close = (a: number[], b: number[]) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9, `${i}: ${v} vs ${b[i]}`));
const hand = Array.from({ length: 63 }, (_, i) => Math.sin(i * 7.3) * 0.1 + 0.5);
const n = normalize(hand)!;

// position, size and side of the hand do not change the features
close(normalize(hand.map((v, i) => v * 3 + (i % 3)))!, n);
close(normalize(hand.map((v, i) => (i % 3 === 0 ? 1 - v : v)), true)!, n);
assert.equal(normalize(Array(63).fill(1)), null);
assert.throws(() => normalize([1, 2, 3]));

// image fractions become pixels, so the same hand in another aspect ratio gives the same features
const at = (w: number, h: number): Hand => ({ left: false, world: hand, image: hand.map((v, i) => (v * 100) / (i % 3 === 1 ? h : w)) });
close(features(at(1280, 720), "image", 1280, 720)!, features(at(640, 480), "image", 640, 480)!);
close(features(at(1280, 720), "world", 1280, 720)!, n);

// forward pass by hand: relu(1*2 + 1, 1*-2) = (3, 0) -> softmax(3, 0)
const p = forward([{ w: [[2, -2]], b: [1, 0] }, { w: [[1, 0], [5, 5]], b: [0, 0] }], [1]);
close(p, [Math.exp(3) / (Math.exp(3) + 1), 1 / (Math.exp(3) + 1)]);
const zeros = Array.from({ length: 63 }, () => [0, 0]);
const fixed = (labels: string[]): Model => ({ input: "world", labels, layers: [{ w: zeros, b: [2, 0] }] });
assert.equal(classify(fixed(["A", "B"]), at(1, 1), 1, 1)?.letter, "A");
assert.equal(classify(fixed(["other", "B"]), at(1, 1), 1, 1), null);

// one take at 30 fps: countdown, ~15 kept frames per second, and too many lost frames make it unusable
function take(lost: number) {
  const r = startRecording("A");
  const seen = new Set<unknown>();
  for (let i = 0; ; i++) {
    const t = 5000 + (i * 1000) / 30;
    const inTake = t - 5000 - COUNTDOWN_MS;
    const got = record(r, { t, ms: 1, width: 1280, height: 720, score: 0.9, hand: inTake >= 0 && inTake < lost ? null : at(1280, 720) });
    seen.add(got);
    if (got === "done") return { take: r.take, seen: [...seen] };
  }
}
const good = take(0);
assert.deepEqual(good.seen, [3, 2, 1, "rec", "done"]);
assert.ok(Math.abs(good.take.frames.length - (TAKE_MS / 1000) * 15) <= 1);
assert.ok(usable(good.take));
assert.ok(usable(take(500).take));
assert.ok(!usable(take(700).take));

console.log("features, classify, dataset: ok");
