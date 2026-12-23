// Recording format and quality rules for /collect. scripts/train.py reads the exported SessionFile.
import type { Hand } from "./features.ts";

/** One camera frame. `t` is video time in ms, `ms` the inference time, `score` the handedness confidence. */
export type Frame = { t: number; ms: number; width: number; height: number; hand: Hand | null; score: number };

export const COUNTDOWN_MS = 3000;
export const TAKE_MS = 3000;
export const STEP_MS = 60; // neighbouring frames are near-duplicates, keep ~15 per second
export const MIN_SCORE = 0.7; // handedness score below this counts as a dropped frame
export const MAX_DROPPED = 0.2;
export const MIN_FRAMES = 20;

export type Take = {
  id?: number; // set by IndexedDB
  sign: string;
  width: number;
  height: number;
  total: number; // camera frames seen in the take
  dropped: number; // of those, without a usable hand
  frames: ({ t: number } & Hand)[];
};
export type Session = { id: string; participant: string; date: string; lighting: string; distance: string };
export type SessionFile = { version: 1; session: Session; takes: Take[] };

export type Recording = { start: number; take: Take };

const round = (v: number) => Math.round(v * 1e5) / 1e5; // well below landmark noise, a third of the file size

export const startRecording = (sign: string): Recording => ({
  start: -1,
  take: { sign, width: 0, height: 0, total: 0, dropped: 0, frames: [] },
});

/** Feeds one camera frame into `r` (mutated). Returns seconds left in the countdown, "rec", or "done". */
export function record(r: Recording, f: Frame): number | "rec" | "done" {
  if (r.start < 0) r.start = f.t;
  const t = f.t - r.start - COUNTDOWN_MS;
  if (t < 0) return Math.ceil(-t / 1000);
  if (t >= TAKE_MS) return "done";
  const { take } = r;
  take.width = f.width;
  take.height = f.height;
  take.total++;
  if (!f.hand || f.score < MIN_SCORE) {
    take.dropped++;
  } else if (!take.frames.length || t - take.frames[take.frames.length - 1].t >= STEP_MS) {
    take.frames.push({ t: Math.round(t), left: f.hand.left, image: f.hand.image.map(round), world: f.hand.world.map(round) });
  }
  return "rec";
}

export const usable = (t: Take) => t.frames.length >= MIN_FRAMES && t.dropped <= t.total * MAX_DROPPED;
