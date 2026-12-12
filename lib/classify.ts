import type { NormalizedLandmark } from "@mediapipe/tasks-vision";

export type Prediction = { letter: string; similarity: number; second?: number }; // second = runner-up probability

// No trained model exists yet (Phase 1). Until one does, nothing is recognised and the UI must not fake it.
// shortcut: stub always returns null, replace with the exported-weights forward pass over normalize() features.
export const classifierReady = false;

export function classify(landmarks: NormalizedLandmark[]): Prediction | null {
  void landmarks;
  return null;
}
