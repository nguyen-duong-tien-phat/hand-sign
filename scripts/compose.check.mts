// Run: npm test
import assert from "node:assert/strict";
import { applyMark, initialState, insert, step, GRACE_MS, HOLD_MS, MAX_GAP_MS, type ComposeState, type Sample } from "../lib/compose.ts";

// feed one sample per 33 ms from t0 until t1, return the committed letters
function run(s: ComposeState, p: Sample | null, t0: number, t1: number) {
  const out: string[] = [];
  for (let t = t0; t <= t1; t += 33) {
    const r = step(s, p, t);
    s = r.state;
    if (r.commit) out.push(r.commit);
  }
  return { s, out };
}
const A: Sample = { letter: "A", similarity: 0.9, second: 0.05 };
const B: Sample = { letter: "B", similarity: 0.9, second: 0.05 };

// commits once after HOLD_MS, not before, and not twice while held
let r = run(initialState, A, 0, HOLD_MS - 1);
assert.deepEqual(r.out, []);
r = run(r.s, A, HOLD_MS, 5000);
assert.deepEqual(r.out, ["A"]);

// same letter cannot repeat without a release; a release past the grace allows it
assert.deepEqual(run(r.s, null, 5000, 5000 + GRACE_MS + 33).out, []);
const released = run(r.s, null, 5000, 5000 + GRACE_MS + 33).s;
assert.deepEqual(run(released, A, 6000, 6000 + HOLD_MS + 33).out, ["A"]);

// a dropout shorter than the grace keeps the hold (no commit, no reset)
let g = run(initialState, A, 0, 800).s;
g = run(g, null, 825, 825 + GRACE_MS - 40).s;
assert.deepEqual(run(g, A, 1000, 1200).out, ["A"]);

// a different letter restarts the hold
r = run(initialState, A, 0, 800);
assert.deepEqual(run(r.s, B, 833, 833 + HOLD_MS - 40).out, []);

// threshold and margin: below 0.6 or top-1 minus top-2 below 0.2 never commits
assert.deepEqual(run(initialState, { letter: "A", similarity: 0.55 }, 0, 3000).out, []);
assert.deepEqual(run(initialState, { letter: "A", similarity: 0.9, second: 0.75 }, 0, 3000).out, []);
assert.deepEqual(run(initialState, { letter: "A", similarity: 0.6, second: 0.35 }, 0, 1200).out, ["A"]);

// nobody saw the hand during a long gap (hidden tab), so the hold starts over; same when the camera clock restarts
r = run(initialState, A, 0, 900);
assert.deepEqual(run(r.s, A, 900 + MAX_GAP_MS + 1, 900 + MAX_GAP_MS + HOLD_MS - 40).out, []);
assert.deepEqual(run(r.s, A, 10, HOLD_MS - 40).out, []);

// marks: last letter that can carry it, one shape + one tone, same mark again removes it, always NFC
assert.equal(applyMark("TOAN", "sắc"), "TOÁN");
assert.equal(applyMark("VIET", "mũ"), "VIÊT");
assert.equal(applyMark("VIÊT", "nặng"), "VIỆT");
assert.equal(applyMark("VIỆT", "mũ"), "VIẸT");
assert.equal(applyMark("Ấ", "huyền"), "Ầ");
assert.equal(applyMark("Ấ", "trăng"), "Ắ");
assert.equal(applyMark("ƯƠ", "móc"), "ƯO");
assert.equal(applyMark("Á", "sắc"), "A");
assert.equal(applyMark("MA B", "sắc"), "MA B"); // never reaches into the previous word
assert.equal(applyMark("", "sắc"), "");
assert.equal(insert("U", "móc"), "Ư");
assert.equal(insert("Ư", "Đ"), "ƯĐ");
assert.equal(applyMark("ỆỮ", "hỏi").normalize("NFC"), applyMark("ỆỮ", "hỏi"));

console.log("compose: ok");
