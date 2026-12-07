# Hand Sign: plan

Free, in-browser **Vietnamese sign language (VSL) demo / learning tool** (never "translator"). Real ML work: own dataset, own model on MediaPipe hand landmarks, honest evaluation, polished Vercel demo. Everything runs on-device; video never leaves the machine.

## Decisions

- No VSL-fluent checker available yet. **Southern (Ho Chi Minh City) variant first**, Northern later.
- **~4 weeks, laptop only.** Phone is out of scope for the app; a phone-friendly `/collect` page is an option to test in Phase 0.
- Dataset publishing decided later. Code licence: MIT.
- UI in Vietnamese, README in English. One-handed signs, fingerspelling letters first.

## Rules this plan lives by

1. **Nothing is "verified" until a real VSL user signs off.** Every sign carries `verified: false` in data, UI and README until then.
2. **Gate:** the public `/learn` route only contains signs with `verified: true`. Until any exist, ship a *gesture recognition demo* (free-play mode), not a teaching tool. Reword the portfolio note from "trainer" to "demo" in the meantime.
3. Split by **person**, never by frame. LOPO evaluation is never cut.
4. Link out to dictionary sources; never re-host their videos or images.

## Schedule (4 weeks)

| Week | Work | Ships |
|---|---|---|
| 1 | Phase 0 spike + deploy + sign sourcing + collector page; **send `/collect` to friends; send the reviewer outreach (dated)** | Landmarks on Vercel; `signs.json` v0; LOPO feature choice |
| 2 | Phase 1: record, normalise, KNN vs MLP, `other` class, confusion matrix, per-person split | Live static prediction, honest metrics |
| 3 | Phase 3 on static signs (learning mode, score, feedback) | Usable demo (the fallback release) |
| 4 | Phase 4: evaluation, README, GIF, results table | Final demo |

**Phase 2 (moving signs) is v2, not part of the 4 weeks.** Start it only if everything above ships early.

Checkpoint at end of week 2: if fewer than 3 people have recorded, LOPO is meaningless. Then either keep recruiting before touching Phase 3, or report within-person results clearly labelled as such.

---

## Phase 0: Spike (days 1-3)

1. `create-next-app` (App Router, TS, Tailwind). **Read `node_modules/next/dist/docs/` before writing Next-specific code** (client-only rules, `public/` handling, wasm headers, Turbopack vs webpack).
2. Install `@mediapipe/tasks-vision` (pin the version; wasm and JS must match). Copy `wasm/` and `hand_landmarker.task` into `public/mediapipe/` (self-hosted, no CDN).
3. One client page: webcam -> `HandLandmarker` (VIDEO mode, 1 hand) -> canvas draws 21 points + bones. Show FPS, detection-loss counter, handedness.
4. React 19 strict-mode safety: init once (ref guard), `close()` the landmarker and stop camera tracks on unmount, no duplicate rAF loops. Navigate away and back 10 times.
5. Stability test: hold a hand still 10 s and log jitter (std-dev per point); rotate, move to edge, partial occlusion, fist. Numbers go in `docs/spike.md`.
6. Test the collector flow on a phone browser (camera, portrait, selfie mirroring); decide if friends may record on phones.
7. Deploy to Vercel Hobby; confirm camera over HTTPS and that wasm/task files load from `/mediapipe/`.

Done: deployed URL shows skeleton at >=25 FPS on the laptop; reopening 10 times leaves one camera stream and no console errors; `docs/spike.md` has jitter and loss numbers.

## Phase 1: Static fingerspelling (days 4-12)

1. **Sign list v0** from the sourcing process below -> `data/signs.json`.
2. **Features** (`lib/features.ts`, pure functions, unit-tested): wrist as origin, divide by hand size (wrist to middle-MCP), flatten to 63 floats; mirror left hand to right so one model serves both hands (still record handedness). **Decide `worldLandmarks` vs image landmarks at end of week 1 by running LOPO on both**, not "either".
3. **Collector** `/collect`: anonymous participant id, hand, sign; consent checkbox before camera; 3-2-1 countdown; ~3 s per take; live count per sign and person; discard last take; exports one JSON file (no backend).
4. **Quality filter at record time:** drop frames with no hand or low handedness score; reject a take with >20% dropped frames.
5. **`other` class:** record random hand poses and transitions between signs, so the live demo can say "not a sign" instead of guessing. It appears in the confusion matrix.
6. **Trainer:** a script (or a route blocked in production via `notFound()`), never a page that ships to Vercel.
   - Baseline 1: KNN (k=5) in plain TS, no ML runtime.
   - Baseline 2: MLP 63 -> 64 -> 32 -> N softmax (~10k params). **Prefer training in Python and exporting weights as JSON, with a ~20-line forward pass in TS**, to avoid bundling TF.js and compatibility worries with React 19 / Next 16. Keep TF.js only if a CNN is added later. Decide on day 2 after a toy test of both.
   - Augmentation (training only): in-plane rotation +-15 deg, scale +-10%, gaussian noise, mirror.
7. **Evaluation** (`lib/eval.ts`): leave-one-person-out CV, macro-F1, per-class recall, confusion matrix heatmap, top confused pairs; plus the naive random-frame split next to it to show the inflation.
8. **Free-play mode** (a mode inside `/learn`, not a separate route): smoothed prediction (EMA + majority over last 8 frames + min confidence), top-3 shown.

Done: `/collect` produces a file; trainer prints LOPO macro-F1 and a confusion matrix; live page names a held sign and says "no hand" / "other" correctly; KNN vs MLP numbers in `docs/results.md`.

## Phase 3: Learning mode (week 3, static signs only)

1. Lesson flow: pick sign -> reference panel (own written description + link to the source entry) -> camera -> hold 1 s -> score -> next.
2. **Score:** softmax probability alone is overconfident. Combine it with distance to the class centroid in feature space, so "close but not right" is visible. Copy must say it measures similarity to the training data, not correctness.
3. **Feedback:** compare normalised landmarks / joint angles to the class mean and name the biggest deviating finger ("index finger more curled than the example").
4. Progress in `localStorage` only; no accounts.
5. Always visible: "Unverified demo, Southern VSL, not reviewed by a VSL user. Not a translator." (Removed per sign only when `verified` flips.)
6. Translate / spelling mode: cut.

Done: complete a 10-sign lesson, get a score and one tip per attempt, refresh and see saved progress.

## Phase 4: Evaluation and polish (continuous, final week focused)

- `docs/results.md` matrix: left vs right hand, lighting (bright, dim, backlit), distance, background, glasses/sleeves; macro-F1 per condition.
- Error analysis: confusion pairs, landmark plots for the worst pair.
- Perf: inference ms per frame, bundle size, first-load time.
- README (portfolio-readme skill): problem, demo GIF, Mermaid architecture, LOPO results, limitations (including "no VSL expert review"), reproduction steps, privacy note.
- Issue template "Sign correction" so a VSL user can report errors.

## v2 (not in the 4 weeks): moving signs

~8-10 words, only with a trustworthy source per word. Resample each take to 30 frames by timestamp, per-frame features + velocity, trim idle head/tail, reset buffer on hand loss. Baseline DTW to class templates, then a small 1D-CNN (LSTM only if it fails). Same LOPO evaluation, reported with per-fold spread.

---

## VSL source plan (do not guess signs)

Findings so far (read home pages only; confirm yourself):

- **Asian Signbank** is the only lexical resource the Hamburg Sign Language Compendium lists for Ho Chi Minh City Sign Language (ISO 639-3 `hos`): <https://www.sign-lang.uni-hamburg.de/lr/compendium/language/hos.html>. Best primary candidate. **Not yet opened: first task of week 1** is to check coverage, per-entry videos and licence/terms.
- **tudienngonngukyhieu.com**: Vietnamese dictionary with videos and a fingerspelling section (A B C D E G H I K L M N O Q R S T U V W X Y Đ visible; no F J P Z seen). Concerns: no named operator, entries not labelled by region, unrelated betting links, no terms page. **Reference only**, until its origin is clear.
- Tone marks and modified letters (Ă Â Ê Ô Ơ Ư): no evidence found yet of how they are signed. Open question.

Process

1. Week 1: per candidate sign, write in `data/signs.json`: `id`, Vietnamese label, `sourceUrl`, `sourceRegion` as the source states it (or "unlabelled"), `type: static|moving` read from the source video, own text description (handshape, location, movement, orientation), `verified: false`, `notes`.
2. Only signs with a region-labelled Southern source enter the Southern list; unlabelled ones are parked.
3. Reviewer outreach with a date: Deaf association in Ho Chi Minh City, special-education programs, local Deaf teachers. Approach as collaboration and credit whoever helps. Flip `verified` only on their yes, and record who and when.
4. Which signs need movement is a column from step 1, not a guess.
5. Check each source's terms before using content beyond links.

## Data plan

- A **take** = one ~3 s recording (~90 frames at 30 fps, subsampled every 2-3). Frames in one take are near-duplicates: split by person, never by frame.
- Static: ~25 signs x 12-18 takes per person (near/far, slight tilt/rotation) x target **5 people** (4 friends + you). Minimum 3 or LOPO means nothing. Roughly 1,900 takes, ~60k kept frames (~15 MB as Float32).
- Final report: LOPO over the training people plus **one completely held-out person** never used for tuning. With 5 people that is LOPO on 4, so say plainly that the sample is small.
- Protocol (`docs/protocol.md`): 50-70 cm from the laptop, forearm visible, plain wall, vary lighting between sessions, two sessions on different days if possible, both hands where natural.
- Friends get the deployed `/collect` link, a 1-page instruction and consent text (landmarks only, no video stored, anonymous id, can withdraw), and send back one JSON file.
- Normalisers and class weights are fit on training folds only; fixed seeds.

## Folder structure

```
hand-sign/
  app/
    page.tsx            landing + disclaimer
    learn/page.tsx      learning mode + free-play mode
    collect/page.tsx    data collection
  components/           CameraView, HandOverlay, SignCard, ScoreMeter, ConfusionMatrix
  lib/
    mediapipe.ts        init/close HandLandmarker (single instance)
    camera.ts           getUserMedia + cleanup
    features.ts         normalise, mirror, angles (pure, tested)
    smoothing.ts        EMA + vote window
    knn.ts  mlp.ts      models (mlp = forward pass over exported weights)
    eval.ts             LOPO, metrics, confusion
    scoring.ts          score + feedback text
    dataset.ts          parse/validate files, schema version
  scripts/train.*       training (Python or Node), not a shipped route
  data/signs.json       sign list with sources, committed
  data/raw/             recorded files, gitignored
  public/mediapipe/     wasm + hand_landmarker.task (~10 MB, self-hosted)
  public/models/        exported static model (<100 KB)
  docs/                 PLAN.md  spike.md  results.md  protocol.md
  tests/                features, dataset, eval
```

## Risks and early tests

| Risk | Early test | Mitigation |
|---|---|---|
| MediaPipe wasm + Next 16 / React 19 (bundler, strict-mode double init, SSR) | Phase 0 days 1-2, incl. deployed build | Client-only component, wasm in `public/`, single instance via ref, cleanup on unmount |
| TF.js compatibility / maintenance (unconfirmed) | Day 2 toy model | Avoid it: KNN in TS, Python-trained MLP exported as JSON |
| Tracking loss / jitter | Phase 0 numbers | Smoothing, drop low-confidence frames, require N stable frames |
| Similar-looking signs | First confusion matrix | Extra features (distances, angles), flag pairs in UI, more data for the pair |
| Live demo guesses between signs | Live test in week 2 | `other` class + confidence threshold |
| Few people -> noisy metrics; friends' data arrives late | End of week 2 checkpoint | Send `/collect` in week 1; report per-fold spread; recruit >=5 |
| Wrong sign data (no VSL checker) | Week 1 sourcing | `verified:false`, `/learn` gated, correction issue template, region-labelled Southern sources only |
| Left/right mirror bugs (selfie view) | Unit test: mirrored input gives same features | One normalisation path, test both hands |
| Frame-rate differences across devices | Log fps per take | Timestamp-based handling |
| Camera permission / HTTPS | Phase 0 deploy | Clear error states |
| Source licensing | Week 1 | Link out only |

## Cut order if time is short

1. Translate mode (already cut). 2. Phone support in the app. 3. Northern variant. 4. Moving signs (already v2). 5. Per-finger feedback -> single score. 6. Extra features / augmentation tuning. 7. Publishing the dataset.

Never cut: LOPO evaluation, disclaimer and the `verified` gate, week-1 deploy, README with limitations.

## Still open

1. Hours per week (assumed 15-20; under 15 means dropping detailed feedback).
2. Who the friends are, how many, and whether they will record on laptops or phones.
3. Outreach: who contacts the HCMC Deaf organisations, and by which date.

## Verification (end of each phase)

- Phase 0: deployed URL shows the skeleton; `docs/spike.md` numbers.
- Phase 1: trainer outputs LOPO macro-F1 + confusion matrix; `features.ts` tests pass (mirror, scale, translation invariance).
- Phase 3: a full lesson with saved progress.
- Phase 4: `docs/results.md` table complete; README renders on GitHub with GIF and diagram; console clean.
