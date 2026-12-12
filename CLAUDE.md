# Hand Sign

In-browser Vietnamese sign language (VSL) **demo / learning tool** (never call it a "translator"). Webcam -> MediaPipe HandLandmarker -> 21 landmarks, all on-device; video never leaves the machine. Full roadmap, decisions and rules: [docs/PLAN.md](docs/PLAN.md). Measured numbers: [docs/spike.md](docs/spike.md). Portfolio README: [README.md](README.md).

**Status:** Phase 0 (spike) done. Phase 1 (features, collector, trainer, eval) is next; only `lib/features.ts` exists so far (untracked, `normalize()` for hand-size/position-invariant 63-float vectors).

## Stack

Next.js 16.5 (App Router, Turbopack, `cacheComponents` + `partialPrefetching` on), React 19, TypeScript, Tailwind 4 (via `@tailwindcss/turbopack`), `@mediapipe/tasks-vision` pinned at 1.3.0 (wasm and JS versions must match). No test runner yet.

**Next.js here has breaking changes**: read the relevant guide in `node_modules/next/dist/docs/` before writing Next-specific code (see [AGENTS.md](AGENTS.md)).

## Commands

- `npm run dev` / `build` / `start` / `lint`
- `postinstall` copies `node_modules/@mediapipe/tasks-vision/wasm` into `public/mediapipe/`. The model `public/mediapipe/hand_landmarker.task` is committed; everything is self-hosted, no CDN.

## Layout

- [app/](app/): `layout.tsx` (metadata, root layout), `page.tsx` (just renders `CameraView`), `globals.css`.
- [components/CameraView.tsx](components/CameraView.tsx): the whole spike UI. Client component; starts camera, loads landmarker, runs the rAF detection loop, draws skeleton on a canvas, shows FPS / ms per frame / lost-hand count / handedness / GPU-or-CPU, and a 10 s "Đo jitter" take (per-landmark std-dev in px).
- [lib/camera.ts](lib/camera.ts): `startCamera(video, signal)` returns a `stop()` or `null` if aborted mid-permission.
- [lib/mediapipe.ts](lib/mediapipe.ts): `createLandmarker()` (VIDEO mode, 1 hand, GPU delegate with CPU fallback); re-exports `DrawingUtils`, `HandLandmarker`.
- [lib/features.ts](lib/features.ts): landmark normalisation (wrist origin, scale by wrist -> middle-MCP, optional left->right mirror).
- [docs/](docs/): plan and spike results.

## Conventions and gotchas

- **MediaPipe is dynamically imported** in `CameraView` (`await import("@/lib/mediapipe")`) so it stays out of the initial bundle and off the server. Keep it that way.
- **React 19 strict mode runs effects twice.** Cleanup must abort the `AbortController`, cancel rAF, clear the interval, `landmarker.close()` and stop camera tracks. Check `cancelled` after every `await` in the effect.
- Per-frame counters live in a plain object `m`, flushed to React state every 500 ms; do not `setState` in the rAF loop.
- Skip a loop tick unless `video.currentTime` changed (rAF outruns the camera).
- Display is mirrored with a CSS `-scale-x-100` wrapper; the canvas holds raw, unmirrored coordinates and flips with the same wrapper. Landmark x/y are fractions of width/height, so convert to pixels on **both** axes before computing distances (see the `normalize` doc comment).
- UI strings are Vietnamese; code, comments and README are English.
- Comments explain only the "why". Shortcuts get `shortcut: <limit>, <when to upgrade>`.

## Project rules (from the plan)

- Nothing is "verified" until a real VSL user signs off; signs carry `verified: false`. Public `/learn` only shows verified signs.
- Evaluation splits by **recording session**, never by frame; results are labelled "one signer, not tested on other people" until 3+ people have recorded.
- Southern (HCMC) variant first. Never re-host dictionary videos/images; link out.
- Trainer code must not ship to Vercel (script, or a route blocked with `notFound()` in production). Prefer training in Python and exporting JSON weights with a small TS forward pass over bundling TF.js.

## Housekeeping

- `graphify-out/` and `.claude/` are not committed. After adding a feature, run `graphify update .`.
- Commit messages use a `[feat]` / `[docs]` style prefix.
