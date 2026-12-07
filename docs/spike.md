# Phase 0 spike: numbers

Measured by the project owner on a laptop, local dev server (`npm run dev`), 2026-12-07.
Anything not listed here has **not been measured yet**.

## Performance

| Metric | Value |
|---|---|
| | Local dev (take 1) | Deployed on Vercel (take 2) |
|---|---|---|
| Camera stream | 1280x720 | 1280x720 |
| FPS | 59 | 60 |
| Inference per frame | 10.2 ms | 8.9 ms |

Phase 0 target was >= 25 FPS on the laptop: met.

## Jitter (hand held still, 10 s, one take)

| Metric | Local dev (take 1) | Deployed (take 2) |
|---|---|---|
| Frames in take | 599 | 599 |
| Frames with no hand | 0 (0.0%) | 0 (0.0%) |
| Mean per-landmark std-dev | 2.22 px | 0.80 px |
| Max per-landmark std-dev | 3.35 px (landmark #8, index fingertip) | 1.09 px (landmark #8) |

The two takes differ ~3x with identical code, so the spread is mostly between takes (how still the hand was, distance, lighting), not local vs deployed. Treat ~1-3 px at 1280x720 as the range, not a single number. Not yet expressed relative to hand size (wrist to middle-MCP).

## Still to measure

- [x] Lost-frame behaviour (rotate, frame edge, partial occlusion, fist): owner reports tracking stays OK. Qualitative only, no per-gesture lost-frame counts recorded
- [x] Reopen the page 10 times: owner ran it and reported no problems (no stream or console details recorded)
- [x] Phone browser (camera, portrait, selfie mirroring): owner tested on the deployed build and reported OK (no numbers recorded)
- [x] Deployed build on Vercel: production build READY, wasm (`application/wasm`, 14.9 MB), JS glue and `hand_landmarker.task` (7.8 MB) all served 200 from `/mediapipe/`
- [x] Deployed build: camera and skeleton work over HTTPS in a real browser (owner ran take 2 there)
- [x] Which delegate ran: GPU on the owner's laptop (panel label). The 60 FPS / ~9 ms numbers above are GPU numbers; CPU fallback not measured
