<p align="center">
  <img src="public/thumbnail.png" alt="Hand Sign" width="640">
</p>

# Hand Sign

**An in-browser demo that tracks your hand through the webcam, built to type Vietnamese text by fingerspelling the letters of the national sign alphabet. Everything runs on your device; video never leaves the browser.**

![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=nextdotjs)
![React](https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)
![MediaPipe](https://img.shields.io/badge/MediaPipe-Hand%20Landmarker-0097a7)
![Status](https://img.shields.io/badge/status-work%20in%20progress-orange)

**[Live demo](https://hand-sign-two.vercel.app)** (needs a webcam; works on desktop and phone browsers)

<!-- TODO: record a ~10 s GIF of the live page with a hand in frame (macOS: Kap), save as docs/images/demo.gif (< 5 MB) and uncomment:
![Demo](docs/images/demo.gif)
-->

> **Status:** everything is built except the data. Hand tracking, the text composer, the recording page, the trainer and the in-browser classifier work; **no real recordings exist yet, so the shipped model file is empty and the app says so instead of guessing**. This is a gesture-recognition demo, **not a translator**, and no sign is treated as verified until a Vietnamese Sign Language user has reviewed it.

## Highlights

- **Private by design.** Camera frames are processed in the browser with WebAssembly and WebGL. There is no backend, no upload and no account.
- **Real-time on a laptop.** 60 FPS at about 9 ms per frame on the GPU, tracking 21 landmarks of one hand at 1280x720. Also tested in a phone browser.
- **Whole ML pipeline in one repo.** Record landmarks at `/collect`, train with one command, and the browser runs the exported weights with about 20 lines of TypeScript. No ML runtime in the bundle.
- **Built for Vietnamese.** Letters commit after a 1-second hold; circumflex, horn and tone marks are applied to the right letter and always stored as Unicode NFC.
- **Honest about what it is.** The project rules in [docs/PLAN.md](docs/PLAN.md) require held-out evaluation (never a random frame split) and forbid calling any sign verified without a Deaf or VSL reviewer.

## Tech stack

| Layer | Choice | Why |
|---|---|---|
| App | Next.js 16 (App Router), React 19, TypeScript, Tailwind 4 | Client-only camera page, one-click Vercel deploys |
| Hand tracking | `@mediapipe/tasks-vision` 1.3.0, pretrained Hand Landmarker (Apache 2.0) | Production-grade 21-point landmarks in the browser; the project's own work is the data and classifier on top |
| Hosting | Vercel (Hobby), auto-deploy from `main` | HTTPS is required for camera access |
| Classifier | KNN baseline and a small MLP (64, 32) in scikit-learn, exported as JSON (about 70 KB) | No heavy ML runtime in the bundle |

## Architecture

```mermaid
flowchart LR
  Cam[Webcam] -->|getUserMedia| Video[video element]
  Video -->|each new frame| HL[HandLandmarker<br/>WASM + WebGL]
  HL -->|21 landmarks| Loop[requestAnimationFrame loop]
  Loop --> Canvas[Canvas skeleton overlay]
  Loop --> Feat[normalise: position, size,<br/>left/right hand]
  Feat --> MLP[MLP forward pass] --> Hold[1 s hold rules] --> Text[Text editor + marks]
  Loop -->|/collect| DB[(IndexedDB)] --> File[Session JSON]
  File -->|offline| Train[train.py<br/>leave-one-session-out]
  Train -->|parity check, then letters.json| MLP
  subgraph Vercel[Vercel static hosting]
    Files[wasm runtime +<br/>hand_landmarker.task]
  end
  Files -.->|loaded once| HL
```

MediaPipe runs two small models: a palm detector finds the hand, then a landmark model regresses the 21 points from a rotated crop. In video mode it reuses the previous frame's landmarks to crop the next frame, so the detector only reruns when the hand is lost. The wasm runtime and the model are self-hosted, so the app has no CDN dependency.

## Technical challenges

**React strict mode and a black camera.** In development React runs effects twice, so two `getUserMedia` calls overlapped. The cancelled first run finished later and cleared `video.srcObject`, which by then held the second run's stream. Fix: the camera start takes an `AbortSignal`, drops the stream if it was aborted while pending, and cleanup only clears a stream it owns. Reproduced and verified with a fake stream whose two calls resolved in the opposite order.

**Keeping the WASM runtime and the JS in sync.** MediaPipe's JS and wasm must be the same version. A `postinstall` script copies the wasm from `node_modules` into `public/` (git-ignored), and the package version is pinned, so they cannot drift. Verified on the deployed site: wasm is served as `application/wasm`.

**Mirrored view versus model coordinates.** The preview is mirrored like a selfie, but the model expects raw frames and its Left/Right labels assume a mirrored image. The video and canvas share one mirrored wrapper, so the overlay stays aligned while landmarks stay in raw coordinates for later feature extraction. Handedness is normalised in one function, `features()`, used by both recording and live input.

**Python and TypeScript must agree.** Features are computed twice, in numpy for training and in TypeScript for live use. The trainer runs the TypeScript code on 50 recorded frames and refuses to write a model if any probability differs by more than 1e-4.

**Honest scores from one signer.** Frames of one take are near-duplicates, so a random split looks great and means nothing. The trainer splits by recording session, prints the random-split score next to it to show the gap, and only accepts a final session that was never in the tuning files.

## Results

Measured on one laptop with one person (GPU delegate); two 10-second takes holding the hand still. Full numbers and open items are in [docs/spike.md](docs/spike.md).

| Metric | Result |
|---|---|
| Frame rate | 59-60 FPS |
| Inference | 8.9-10.2 ms per frame |
| Landmark jitter (std-dev, 1280x720) | mean 0.80-2.22 px, worst point 1.09-3.35 px (index fingertip) |
| Frames with no hand during the takes | 0 of 599 in each take |

## Limitations

- **No dataset yet, so no accuracy number.** The pipeline has only been tested on synthetic hands and stock photos; [docs/results.md](docs/results.md) stays empty until real sessions are recorded.
- Static signs only: 23 letters, the circumflex and the horn. The breve and the five tones are moving signs in the national chart, so they are buttons on screen.
- Numbers above come from one person on one machine. The two jitter takes differ by about 3x, so treat them as a range.
- A solo project: all data will come from one signer (the author), so results will not say how well it works for other people, and the recordings are imitations of a reference, not native signing.
- No Vietnamese Sign Language reviewer has been involved yet. The handshapes follow the chart in Circular 17/2020/TT-BGDĐT, a national standard; whether Ho Chi Minh City signers use the same shapes is not confirmed.

## Run locally

```bash
git clone https://github.com/nguyen-duong-tien-phat/hand-sign.git
cd hand-sign
npm install        # postinstall copies the MediaPipe wasm into public/
npm run dev        # open http://localhost:3000 and allow the camera
```

Camera access needs `localhost` or HTTPS. In development you can hold a letter key instead of signing.

```bash
npm test                           # hold rules, marks, features, classifier
npm run test:train                 # whole pipeline on synthetic data (needs uv)
npm run train -- data/raw/*.json   # train on sessions exported from /collect
```

Recording steps: [docs/protocol.md](docs/protocol.md).

## Roadmap

1. Record 6 sessions, train, publish the numbers and a demo GIF.
2. Review of the handshapes by a Vietnamese Sign Language user.
3. Later: learning mode with per-finger feedback, moving signs (breve, tones).

Details: [docs/PLAN.md](docs/PLAN.md).

## Contact

<!-- TODO: add your name, LinkedIn and email -->

GitHub: [nguyen-duong-tien-phat](https://github.com/nguyen-duong-tien-phat)

Code licence: [MIT](LICENSE).
