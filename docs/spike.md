# Phase 0 spike: numbers

Measured by the project owner on a laptop, local dev server (`npm run dev`), 2026-12-07.
Anything not listed here has **not been measured yet**.

## Performance

| Metric | Value |
|---|---|
| Camera stream | 1280x720 |
| FPS | 59 |
| Inference per frame | 10.2 ms |

Phase 0 target was >= 25 FPS on the laptop: met.

## Jitter (hand held still, 10 s, one take)

| Metric | Value |
|---|---|
| Frames in take | 599 |
| Frames with no hand | 0 (0.0%) |
| Mean per-landmark std-dev | 2.22 px |
| Max per-landmark std-dev | 3.35 px (landmark #8, index fingertip) |

Not yet expressed relative to hand size (wrist to middle-MCP); needed to judge whether 2.22 px is small.

## Still to measure

- [x] Lost-frame behaviour (rotate, frame edge, partial occlusion, fist): owner reports tracking stays OK. Qualitative only, no per-gesture lost-frame counts recorded
- [ ] Reopen the page 10 times: one camera stream, no console errors
- [ ] Phone browser (camera, portrait, selfie mirroring)
- [ ] Deployed build on Vercel (HTTPS, wasm and model load from `/mediapipe/`)
- [ ] Which delegate ran (GPU or CPU fallback)
