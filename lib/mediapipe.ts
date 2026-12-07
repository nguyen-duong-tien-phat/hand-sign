import { DrawingUtils, FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";

// wasm + model are self-hosted in public/mediapipe (wasm is copied from node_modules on postinstall)
const WASM_DIR = "/mediapipe/wasm";
const MODEL = "/mediapipe/hand_landmarker.task";

export async function createLandmarker() {
  const fileset = await FilesetResolver.forVisionTasks(WASM_DIR);
  const make = (delegate: "GPU" | "CPU") =>
    HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODEL, delegate },
      runningMode: "VIDEO",
      numHands: 1,
    });
  try {
    return await make("GPU");
  } catch {
    return make("CPU"); // some browsers/machines have no usable WebGL
  }
}

export { DrawingUtils, HandLandmarker };
