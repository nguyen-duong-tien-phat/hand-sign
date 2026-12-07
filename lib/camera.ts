// Starts the webcam on `video`. Returns a stop() that releases the camera (tracks stay on otherwise),
// or null if `signal` aborted while the permission/stream was pending (React strict mode runs effects twice).
export async function startCamera(video: HTMLVideoElement, signal: AbortSignal) {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
    audio: false,
  });
  const stop = () => {
    stream.getTracks().forEach((t) => t.stop());
    // a newer start may own the element by now: only clear our own stream
    if (video.srcObject === stream) video.srcObject = null;
  };
  if (signal.aborted) {
    stop();
    return null;
  }
  video.srcObject = stream;
  try {
    await video.play();
  } catch (e) {
    stop();
    if (signal.aborted) return null;
    throw e;
  }
  return stop;
}
