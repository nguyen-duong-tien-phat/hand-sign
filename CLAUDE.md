# Hand Sign

In-browser Vietnamese sign language (VSL) **demo / learning tool** (never call it a "translator"). Webcam -> MediaPipe HandLandmarker -> 21 landmarks, all on-device; video never leaves the machine. Full roadmap, decisions and rules: [docs/PLAN.md](docs/PLAN.md). Measured numbers: [docs/spike.md](docs/spike.md). Portfolio README: [README.md](README.md).

**Status:** all code of the text-composer direction is built. Missing: recordings. `public/models/letters.json` is `null` until `npm run train` has run on real sessions ([docs/protocol.md](docs/protocol.md)); until then no letter is recognised.

## Stack

Next.js 16.5 (App Router, Turbopack, `cacheComponents` + `partialPrefetching` on), React 19, TypeScript, Tailwind 4 (via `@tailwindcss/turbopack`), `@mediapipe/tasks-vision` pinned at 1.3.0 (wasm and JS versions must match). Trainer: Python via `uv` (inline deps in `scripts/train.py`).

**Next.js here has breaking changes**: read the relevant guide in `node_modules/next/dist/docs/` before writing Next-specific code (see [AGENTS.md](AGENTS.md)).

## Commands

- `npm run dev` / `build` / `start` / `lint`
- `npm test`: assert scripts `scripts/*.check.mts` (relative `.ts` imports, no `@/`). `npm run test:train`: synthetic end-to-end, needs `uv`.
- `npm run train -- data/raw/*.json [--final data/final/*.json]`: writes `public/models/letters.json` and `docs/results.md`.
- `postinstall` copies `node_modules/@mediapipe/tasks-vision/wasm` into `public/mediapipe/`. The model `public/mediapipe/hand_landmarker.task` is committed; everything is self-hosted, no CDN.

## Layout

- [app/](app/): `layout.tsx` (metadata, root layout), `page.tsx` (composer), `collect/page.tsx` (recording page), `globals.css`.
- [components/CameraStage.tsx](components/CameraStage.tsx): camera, landmarker, rAF loop, skeleton, loading/error screens. Calls `onFrame(frame)`; used by both screens.
- [components/CameraView.tsx](components/CameraView.tsx): the composer: classify, hold rules, editor, mark row, toolbar.
- [components/Collector.tsx](components/Collector.tsx): `/collect`: consent, countdown, takes, JSON export.
- [data/alphabet.json](data/alphabet.json): the classes (23 letters, `mũ`, `móc`), source chart, handshape text, `verified: false`. `other` is added in code.
- [lib/compose.ts](lib/compose.ts): hold-to-commit rules and Vietnamese marks (pure).
- [lib/classify.ts](lib/classify.ts): model loading, MLP forward pass.
- [lib/dataset.ts](lib/dataset.ts): frame/take/session types, take recorder, quality rules. [lib/takes.ts](lib/takes.ts): IndexedDB.
- [scripts/train.py](scripts/train.py): KNN/MLP, leave-one-session-out, export; runs [scripts/parity.mts](scripts/parity.mts) before writing a model.
- [lib/camera.ts](lib/camera.ts): `startCamera(video, signal)` returns a `stop()` or `null` if aborted mid-permission.
- [lib/mediapipe.ts](lib/mediapipe.ts): `createLandmarker()` (VIDEO mode, 1 hand, GPU delegate with CPU fallback); re-exports `DrawingUtils`, `HandLandmarker`.
- [lib/features.ts](lib/features.ts): landmark normalisation (wrist origin, scale by wrist -> middle-MCP, left->right mirror). `features()` is repeated in numpy in `train.py`: change both together.
- [docs/](docs/): plan and spike results.

## Conventions and gotchas

- **MediaPipe is dynamically imported** in `CameraStage` (`await import("@/lib/mediapipe")`) so it stays out of the initial bundle and off the server. Keep it that way.
- **React 19 strict mode runs effects twice.** Cleanup must abort the `AbortController`, cancel rAF, clear the interval, `landmarker.close()` and stop camera tracks. Check `cancelled` after every `await` in the effect.
- Per-frame counters live in the `meter` ref, flushed to React state every 500 ms; do not `setState` in the rAF loop.
- Skip a loop tick unless `video.currentTime` changed (rAF outruns the camera).
- Display is mirrored with a CSS `-scale-x-100` wrapper; the canvas holds raw, unmirrored coordinates and flips with the same wrapper. Landmark x/y are fractions of width/height, so convert to pixels on **both** axes before computing distances (see the `normalize` doc comment).
- UI strings are Vietnamese; code, comments and README are English.
- Comments explain only the "why". Shortcuts get `shortcut: <limit>, <when to upgrade>`.

## Project rules (from the plan)

- Nothing is "verified" until a real VSL user signs off; signs carry `verified: false`. Public `/learn` only shows verified signs.
- Evaluation splits by **recording session**, never by frame; results are labelled "one signer, not tested on other people" until 3+ people have recorded.
- Alphabet = national chart (Circular 17/2020/TT-BGDĐT), not confirmed for Southern (HCMC) signers. Never label it "Southern". Never re-host dictionary videos/images; link out.
- Trainer code must not ship to Vercel (script, or a route blocked with `notFound()` in production). Prefer training in Python and exporting JSON weights with a small TS forward pass over bundling TF.js.

## Housekeeping

- `graphify-out/` and `.claude/` are not committed. After adding a feature, run `graphify update .`.
- Commit messages use a `[feat]` / `[docs]` style prefix.

## Agent skills

### Issue tracker

Issues live in GitHub Issues (`nguyen-duong-tien-phat/hand-sign`), via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.
