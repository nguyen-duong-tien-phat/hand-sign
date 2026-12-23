# Hand Sign: plan

Free, in-browser **Vietnamese sign language (VSL) demo / learning tool** (never "translator"). Real ML work: own dataset, own model on MediaPipe hand landmarks, honest evaluation, polished Vercel demo. Everything runs on-device; video never leaves the machine.

## Direction (2026-12-12): fingerspelling text composer

**Status (2026-12-23):** Phases A and C are built, and the code part of B and D. Left: recordings (C5), the tuning and live test that need them (D2, D3), the GIF, and a VSL reviewer (B3). Steps: [protocol.md](protocol.md).

**Decided 2026-12-23, from the chart in Circular 17/2020/TT-BGDĐT (appendix, page 4):**

- 23 letters have their own static handshape: A B C D Đ E G H I K L M N O P Q R S T U V X Y. Â Ê Ô are letter + `mũ`, Ơ Ư are letter + `móc`, Ă is letter + `trăng`.
- `mũ` and `móc` are static, so they are classes. `trăng` and the five tones move, so v1 has them as on-screen buttons. Classes: 23 + 2 + `other` = 26, not 30.
- The chart is a **national** standard, not region-labelled. The UI therefore no longer says "Southern". Owner: confirm with a Southern signer, or change the classes in `data/alphabet.json`.
- KNN and evaluation live in `scripts/train.py` (scikit-learn), so `lib/knn.ts`, `lib/eval.ts` and `lib/mlp.ts` were not needed. No scale or mirror augmentation: normalisation removes both.

### Goal

A person types Vietnamese text in the browser by fingerspelling Southern VSL letters to the webcam. Everything runs on-device.

### Scope

- **In (v1):** static handshapes from one hand; letters appended to a document-like editor; toolbar: Space, Backspace, New line, Clear (with confirm), Copy, Download .txt; on-screen disclaimer (unverified demo, Southern VSL, one signer, not a translator).
- **Out (non-goals):** word and moving signs, sentence translation, autocorrect or word prediction, draft autosave, accounts, backend, Northern variant, phone as a target, dataset publishing.

### Requirements

- R1. A letter enters the text only after a stable hold (rules below). Never on a single frame.
- R2. Text is Unicode NFC, so `Đ Ă Â Ê Ô Ơ Ư` copy and download correctly.
- R3. Toolbar works by mouse and keyboard; Vietnamese labels plus `aria-label`; usable at 375 px.
- R4. With no model, no letter is added and the UI says so ("Chưa có mô hình nhận dạng"). Never a guess.
- R5. Trainer and training data never ship to Vercel.

### Input rules (stable hold)

- **Hold 1 s:** same letter for 1000 ms of `video.currentTime` before it commits. Show a progress bar.
- **Release before repeat:** after a commit, the same letter cannot commit again until a release (no sign, `other`, no hand, or a different letter). "oo" needs a release in between.
- **Threshold:** probability >= 0.6 (current `MIN_SIMILARITY`) and top-1 minus top-2 >= 0.2. Start values; tune on eval sessions only.
- **Grace:** a drop of <= 150 ms (`GRACE_MS`) does not reset the hold; longer is a release.
- **Where:** pure function in `lib/compose.ts` (state in, state out), unit-tested. `CameraView` only calls it. Today this logic sits inside the rAF loop.

### Dev fallback (before the model exists)

- Dev only (`process.env.NODE_ENV !== "production"`): keys emit a letter into the same hold logic, so the editor and rules are tested without a camera.
- Not in production builds.

### Vietnamese alphabet and marks (blocker)

- Standard Vietnamese alphabet: 29 letters. A Ă Â B C D Đ E Ê G H I K L M N O Ô Ơ P Q R S T U Ư V X Y.
- The sign alphabet may differ. The one source seen so far lists a subset (no F, J, P, Z). The letter list must come from a region-labelled Southern source.
- Diacritic letters (Ă Â Ê Ô Ơ Ư Đ): no source shows how they are signed. Option A: own handshapes if the source has them. Option B: base letter, then an on-screen mark picker.
- Tones (sắc, huyền, hỏi, ngã, nặng): no source found. Proposal: an on-screen tone row applies a mark to the last letter. No tone gestures in v1.

### Classifier (the real blocker)

- Pipeline: `features.ts` normalise -> Python trainer -> JSON weights -> ~20-line TS forward pass -> `classify()`.
- Classes: 29 letters + `other` (~30). Owner records 5+ sessions on different days, lighting and distances; ~15 takes per letter per session, ~3 s each.
- Baseline: KNN (k=5) in TS first. Then MLP 63 -> 64 -> 32 -> 30 softmax, trained in Python, exported as JSON.
- Evaluation: leave-one-session-out; one final session recorded last and never used for tuning. Label every result "one signer, not tested on other people" until 3+ people record.
- Augmentation (training only): rotation +-15 deg, scale +-10%, noise, mirror.

### UI changes (CameraView)

- Remove the chat log: `Line` type, `addLine`, "Camera đã bật" messages, similarity % shown to users.
- Replace `draft: Letter[]` with the editor text (string). Beside the camera: live candidate letter and hold bar.
- Toolbar (placeholder labels, designer to finalise): Dấu cách, Xóa ký tự, Xuống dòng, Xóa hết, Sao chép, Tải .txt. Add the tone row if approved.
- Download: UTF-8 with BOM, so Windows Notepad shows diacritics.
- Debug stats (fps, ms, delegate) only in dev. The jitter take leaves the composer; numbers stay in `docs/spike.md`.

### Risks

| Risk | Mitigation |
|---|---|
| No alphabet source confirmed; letters may be wrong | Phase B first; `verified: false`; disclaimer |
| Diacritic and tone input unsolved | Mark picker; ask a VSL reviewer |
| Accidental letters during hand transitions | 1 s hold, release rule, `other` class |
| 1 s per letter feels slow | Tune on eval sessions; user test in Phase D |
| One signer; imitation, not native signing | "one signer" label everywhere |
| 4-week schedule may not cover Phase C | Re-plan after Phase B; cut order below |

### Acceptance criteria (proposal, owner to approve numbers)

- A1. Hold rules pass unit tests: 1 s hold, release before repeat, 150 ms grace, `other` = release.
- A2. Editor: space, backspace, newline, clear (confirm), copy and .txt keep `Đ Ơ Ư` intact in desktop Chrome and Safari.
- A3. No model, or dev fallback off: no letter is ever added.
- A4. Live model: macro-F1 on the final held-out session, labelled "one signer"; 0 committed letters in a 60 s no-sign clip.
- A5. >= 25 FPS at 1280x720 on the laptop (spike: 59 FPS).
- A6. Usable at 375 px; every toolbar button has a Vietnamese label and `aria-label`.
- A7. Disclaimer visible; "translator" appears only as "not a translator".
- A8. Classifier JSON < 100 KB; no trainer code in the Vercel build.

### Plan

Owner tags: `designer`, `coder`, `senior`, `docs`. `[DESIGN]` and `[SENIOR]` mark those steps. **you** = manual steps (recording, source checks, decisions).

**Phase A: composer shell (no model)**
- [x] A1. [DESIGN] Editor and toolbar layout; states: loading, no model, denied, error; 375 px. Owner: `designer`.
- [x] A2. `lib/compose.ts` hold rules and unit tests. Owner: `coder`.
- [x] A3. [SENIOR] Review hold logic and rAF / strict-mode cleanup. Owner: `senior`.
- [x] A4. Wire editor: append, space, backspace, newline, clear (confirm), copy, .txt download; remove chat log. Owner: `coder`.
- [x] A5. Dev-only key fallback into the hold logic. Owner: `coder`.

**Phase B: alphabet and marks (blocks Phase C)**
- [x] B1. (Done from the national chart instead of Asian Signbank, see Status.) Check Asian Signbank coverage, licence and per-letter videos (link out only). Owner: **you**. Then write `data/alphabet.json` (letter, `sourceUrl`, `sourceRegion`, handshape text, `verified: false`). Owner: `docs`.
- [x] B2. Decide diacritic and tone input (options above). Owner: **you** decides; `designer` [DESIGN] for the picker.
- [ ] B3. Start VSL reviewer outreach, with a date. Owner: **you**.

**Phase C: classifier (old Phase 1)**
- [x] C1. Feature tests (mirror, scale, translation); choose worldLandmarks vs image landmarks by leave-one-session-out. Owner: `coder`, `senior` review.
- [x] C2. [DESIGN] `/collect` for your sessions: consent, countdown, per-letter counts, JSON export. Owner: `coder`.
- [x] C3. [SENIOR] Trainer `scripts/train.py`: KNN and MLP, leave-one-session-out, confusion matrix, JSON export. Owner: `senior`.
- [x] C4. [SENIOR] TS forward pass `lib/mlp.ts` plus parity test against Python (max diff 1e-4 on 50 frames). Owner: `senior`.
- [ ] C5. Record 5+ sessions, with the final session held back. Owner: **you**.

**Phase D: live input**
- [x] D1. Real `classify()` loading the JSON; keep the stub when the JSON is missing. Owner: `coder`.
- [ ] D2. Tune threshold and margin on eval sessions only; run the final session once. Owner: `senior`, **you**.
- [ ] D3. Live test: 60 s no-sign clip, then type a sample sentence. Owner: **you**.

**Phase E: release**
- [ ] E1. Final disclaimer copy; README (portfolio-readme) with limits: one signer, no VSL reviewer yet. Owner: `docs`.
- [ ] E2. Deploy; check model loads from `/models/`; confirm no trainer in the build. Owner: `coder`.
- [ ] E3. Run `graphify update .` after features land. Owner: `coder`.

### Blocked / unclear

- [ ] Do Southern signers use the national chart's handshapes? Does not block recording, but a "no" means re-recording those letters.
- [x] Tones: on-screen row (they are moving signs in the chart).
- [ ] Hold time: keep 1 s per letter (spec), or try 0.8 s after a user test?
- [ ] Public composer before a VSL reviewer signs off? Proposal: yes, as a demo with the disclaimer and `verified: false` letters.
- [ ] Keep the draft across reloads (localStorage)? Proposal: no in v1.

### Later (postponed, not in this direction)

- [ ] Learning mode: lessons, verified-only `/learn`, scoring, feedback, progress (old Phase 3; `SignCard`, `ScoreMeter`, `scoring.ts`).
- [ ] v2 moving signs and word-level signs (DTW, 1D-CNN).
- [ ] Northern variant, phone support, dataset publishing, jitter tool page.

---

## Decisions

- Direction changed 2026-12-12: text composer first. Learning mode and moving signs are Later.
- No VSL-fluent checker available yet. **Southern (Ho Chi Minh City) variant first**, Northern later.
- **~4 weeks, laptop only.** The camera also works in a phone browser (tested in Phase 0), but the phone is not a target of the app.
- **Solo personal project: one person (the owner), no friends or collaborators to record data.** The owner records everything; other signers (family, colleagues, online groups) are a bonus, never a dependency. Consequence for evaluation: the primary split is by **recording session**, and every result is labelled **"one signer, not tested on other people"** until at least 3 people have recorded.
- The owner is probably not a fluent VSL signer, so recordings are **imitations of a reference**, not native signing. This is stated in the README and results, and only a VSL reviewer can remove that caveat.
- Dataset publishing decided later. Code licence: MIT.
- UI in Vietnamese, README in English. One-handed signs, fingerspelling letters first.

## Rules this plan lives by

1. **Nothing is "verified" until a real VSL user signs off.** Every sign carries `verified: false` in data, UI and README until then.
2. **Gate:** the public `/learn` route only contains signs with `verified: true`. (`/learn` is Later.) Until any exist, the public screen is the text composer, a *gesture recognition demo*, not a teaching tool. Reword the portfolio note from "trainer" to "demo" in the meantime.
3. Split by **session** (and by person once 3+ people exist), never by frame. Held-out evaluation is never cut. With one signer, results say so everywhere (UI, README, `docs/results.md`).
4. Link out to dictionary sources; never re-host their videos or images.

## Schedule (4 weeks)

| Week | Work | Ships |
|---|---|---|
| 1 | Phase 0 spike + deploy + sign sourcing + collector page; **start the reviewer outreach (dated); share `/collect` with anyone willing (family, colleagues, online groups)** | Landmarks on Vercel; `signs.json` v0; leave-one-session-out feature choice |
| 2 | Phase 1: record, normalise, KNN vs MLP, `other` class, confusion matrix, per-session split | Live static prediction, honest metrics |
| 3 | Direction Phases A-D: composer, alphabet, classifier, live input (replaces learning mode, see Direction) | Usable demo (the fallback release) |
| 4 | Phase 4: evaluation, README, GIF, results table | Final demo |

**Phase 2 (moving signs) is v2, not part of the 4 weeks.** Start it only if everything above ships early.

Checkpoint at end of week 2: with fewer than 3 people recorded (the expected case), report leave-one-session-out results clearly labelled "one signer". If 3 or more people have recorded, also run leave-one-person-out (LOPO) and report both.

---

## Phase 0: Spike (days 1-3)

1. `create-next-app` (App Router, TS, Tailwind). **Read `node_modules/next/dist/docs/` before writing Next-specific code** (client-only rules, `public/` handling, wasm headers, Turbopack vs webpack).
2. Install `@mediapipe/tasks-vision` (pin the version; wasm and JS must match). Copy `wasm/` and `hand_landmarker.task` into `public/mediapipe/` (self-hosted, no CDN).
3. One client page: webcam -> `HandLandmarker` (VIDEO mode, 1 hand) -> canvas draws 21 points + bones. Show FPS, detection-loss counter, handedness.
4. React 19 strict-mode safety: init once (ref guard), `close()` the landmarker and stop camera tracks on unmount, no duplicate rAF loops. Navigate away and back 10 times.
5. Stability test: hold a hand still 10 s and log jitter (std-dev per point); rotate, move to edge, partial occlusion, fist. Numbers go in `docs/spike.md`.
6. Test the camera page on a phone browser (camera, portrait, selfie mirroring); decide if other people may record on phones.
7. Deploy to Vercel Hobby; confirm camera over HTTPS and that wasm/task files load from `/mediapipe/`.

Done: deployed URL shows skeleton at >=25 FPS on the laptop; reopening 10 times leaves one camera stream and no console errors; `docs/spike.md` has jitter and loss numbers.

**Status: done 2026-12-07** (see `docs/spike.md`; live at the Vercel URL, tested on a phone).

## Phase 1: Static fingerspelling (days 4-12) = Direction Phase C

1. **Sign list v0** from the sourcing process below -> `data/signs.json`.
2. **Features** (`lib/features.ts`, pure functions, unit-tested): wrist as origin, divide by hand size (wrist to middle-MCP), flatten to 63 floats; mirror left hand to right so one model serves both hands (still record handedness). **Decide `worldLandmarks` vs image landmarks at end of week 1 by running leave-one-session-out on both**, not "either".
3. **Collector** `/collect`: anonymous participant id, **session label (date, lighting, distance)**, hand, sign; consent checkbox before camera; 3-2-1 countdown; ~3 s per take; records both `landmarks` and `worldLandmarks` per frame; live count per sign, person and session; discard last take; exports one JSON file (no backend).
4. **Quality filter at record time:** drop frames with no hand or low handedness score; reject a take with >20% dropped frames.
5. **`other` class:** record random hand poses and transitions between signs, so the live demo can say "not a sign" instead of guessing. It appears in the confusion matrix.
6. **Trainer:** a script (or a route blocked in production via `notFound()`), never a page that ships to Vercel.
   - Baseline 1: KNN (k=5) in plain TS, no ML runtime.
   - Baseline 2: MLP 63 -> 64 -> 32 -> N softmax (~10k params). **Prefer training in Python and exporting weights as JSON, with a ~20-line forward pass in TS**, to avoid bundling TF.js and compatibility worries with React 19 / Next 16. Keep TF.js only if a CNN is added later. Decide on day 2 after a toy test of both.
   - Augmentation (training only): in-plane rotation +-15 deg, scale +-10%, gaussian noise, mirror.
7. **Evaluation** (`lib/eval.ts`): leave-one-session-out CV (plus leave-one-person-out when 3+ people exist), macro-F1, per-class recall, confusion matrix heatmap, top confused pairs; plus the naive random-frame split next to it to show the inflation.
8. **Composer input** (replaces free-play mode, see Direction): the hold rules decide commits, not EMA or majority vote.

Done: `/collect` produces a file; trainer prints leave-one-session-out macro-F1 and a confusion matrix; live page names a held sign and says "no hand" / "other" correctly; KNN vs MLP numbers in `docs/results.md`.

## Later: Phase 3 learning mode (postponed 2026-12-12, not in the current direction)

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
- README (portfolio-readme skill): problem, demo GIF, Mermaid architecture, held-out results, limitations (including "one signer" and "no VSL expert review"), reproduction steps, privacy note.
- Issue template "Sign correction" so a VSL user can report errors.

## Later: v2 moving signs (postponed; not in the 4 weeks)

~8-10 words, only with a trustworthy source per word. Resample each take to 30 frames by timestamp, per-frame features + velocity, trim idle head/tail, reset buffer on hand loss. Baseline DTW to class templates, then a small 1D-CNN (LSTM only if it fails). Same held-out evaluation, reported with per-fold spread.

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

- A **take** = one ~3 s recording (~90 frames at 30 fps, subsampled every 2-3). Frames in one take are near-duplicates: split by session, never by frame.
- Static: ~25 signs x 12-18 takes per session (near/far, slight tilt/rotation) x **at least 5 sessions by the owner**, on different days, lighting, distances and hands. Roughly 1,900 takes, ~60k kept frames (~15 MB as Float32). Other people's sessions, if any, are added and tracked by participant id.
- Final report: leave-one-session-out over the tuning sessions plus **one final session recorded last and never used for tuning**. One signer means no claim about other people's hands or signing style; say so plainly. If 3+ people record, add LOPO and one fully held-out person.
- Protocol (`docs/protocol.md`): 50-70 cm from the laptop, forearm visible, plain wall, vary lighting between sessions, two sessions on different days if possible, both hands where natural.
- Anyone else who records gets the deployed `/collect` link, a 1-page instruction and consent text (landmarks only, no video stored, anonymous id, can withdraw), and send back one JSON file.
- Normalisers and class weights are fit on training folds only; fixed seeds.

## Folder structure

```
hand-sign/
  app/
    page.tsx            landing + disclaimer
    learn/page.tsx      Later: learning mode
    collect/page.tsx    data collection
  components/           CameraView, HandOverlay, SignCard, ScoreMeter, ConfusionMatrix
  lib/
    mediapipe.ts        init/close HandLandmarker (single instance)
    camera.ts           getUserMedia + cleanup
    features.ts         normalise, mirror, angles (pure, tested)
    compose.ts          hold rules and editor state (pure, tested)
    knn.ts  mlp.ts      models (mlp = forward pass over exported weights)
    eval.ts             leave-one-session-out (+ LOPO when 3+ people), metrics, confusion
    scoring.ts          Later: score + feedback text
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
| One signer: metrics say nothing about other people; data is imitation, not native signing | End of week 2 checkpoint | Leave-one-session-out; label every result "one signer"; share `/collect` opportunistically; VSL reviewer outreach |
| Wrong sign data (no VSL checker) | Week 1 sourcing | `verified:false`, `/learn` gated, correction issue template, region-labelled Southern sources only |
| Left/right mirror bugs (selfie view) | Unit test: mirrored input gives same features | One normalisation path, test both hands |
| Frame-rate differences across devices | Log fps per take | Timestamp-based handling |
| Camera permission / HTTPS | Phase 0 deploy | Clear error states |
| Source licensing | Week 1 | Link out only |

## Cut order if time is short

1. Translate mode (already cut). 2. Phone support in the app. 3. Northern variant. 4. Moving signs (already v2). 5. Per-finger feedback -> single score. 6. Extra features / augmentation tuning. 7. Publishing the dataset.

Never cut: held-out evaluation (leave-one-session-out), disclaimer and the `verified` gate, week-1 deploy, README with limitations.

## Still open

1. Hours per week (assumed 15-20; under 15 means dropping detailed feedback).
2. Whether any other person (family, colleagues, online groups) will record. Not required; the plan works with the owner alone.
3. Outreach: who contacts the HCMC Deaf organisations, and by which date.

## Verification (end of each phase)

- Phase 0: deployed URL shows the skeleton; `docs/spike.md` numbers.
- Phase 1: trainer outputs leave-one-session-out macro-F1 + confusion matrix; `features.ts` tests pass (mirror, scale, translation invariance).
- Direction Phase A: toolbar and hold rules work with the dev fallback. Phase D: acceptance A1-A8 met on the final session.
- Later (old Phase 3): a full lesson with saved progress.
- Phase 4: `docs/results.md` table complete; README renders on GitHub with GIF and diagram; console clean.
