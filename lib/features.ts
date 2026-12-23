// A hand = 21 MediaPipe landmarks flattened as [x0,y0,z0, x1,y1,z1, ...] = 63 numbers.
// Index 0 is the wrist, index 9 the middle-finger knuckle (MCP).
export const FEATURE_LEN = 63;
const MIDDLE_MCP = 9 * 3;

/**
 * Wrist becomes the origin, then everything is divided by the wrist -> middle-MCP distance,
 * so the result does not depend on where the hand is or how close it is to the camera.
 * `flipX` mirrors a left hand into a right one so one model serves both hands.
 * Image landmarks must already be in pixel units on every axis (`features` below does that):
 * MediaPipe's x/y are fractions of different sides (width, height), which distorts the hand size.
 * Returns null when the hand has no size (degenerate frame); the caller drops that frame.
 */
export function normalize(flat: readonly number[], flipX = false): number[] | null {
  if (flat.length !== FEATURE_LEN) throw new Error(`expected ${FEATURE_LEN} numbers, got ${flat.length}`);
  const size = Math.hypot(flat[MIDDLE_MCP] - flat[0], flat[MIDDLE_MCP + 1] - flat[1], flat[MIDDLE_MCP + 2] - flat[2]);
  if (!(size > 1e-6)) return null;
  const sx = flipX ? -1 / size : 1 / size;
  const s = 1 / size;
  return flat.map((v, i) => (i % 3 === 0 ? (v - flat[0]) * sx : (v - flat[i % 3]) * s));
}

/** One detected hand, landmarks flattened. `image` is in frame fractions as MediaPipe returns it, `world` in metres. */
export type Hand = { left: boolean; image: number[]; world: number[] };
export type LandmarkInput = "image" | "world";

/**
 * Classifier input for one frame. scripts/train.py repeats this in numpy: change both together.
 * `left` is MediaPipe's own label, which may be swapped on raw (unmirrored) frames. That is harmless
 * as long as recording and live use take it from the same place.
 */
export function features(hand: Hand, input: LandmarkInput, width: number, height: number) {
  // z is on the same scale as x
  const flat = input === "world" ? hand.world : hand.image.map((v, i) => v * (i % 3 === 1 ? height : width));
  return normalize(flat, hand.left);
}
