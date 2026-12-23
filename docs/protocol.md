# Recording protocol

What only a person can do: record the signs. Everything after that is two commands.

## Before the first session

1. Open the chart: [Circular 17/2020/TT-BGDĐT, appendix page 4](https://hoatieu.vn/phap-luat/thong-tu-17-2020-tt-bgddt-quy-dinh-chuan-ve-ngon-ngu-ky-hieu-cho-nguoi-khuyet-tat-202400).
   The descriptions in `data/alphabet.json` were written from these drawings and nobody who signs has checked them. **If a description and the drawing disagree, follow the drawing** and fix the file.
2. Practise until every letter is comfortable. A wrong handshape recorded 75 times becomes a confident wrong model.

## Each session (about 45 minutes)

1. `npm run dev`, open <http://localhost:3000/collect> (the deployed `/collect` works too). Use Chrome.
2. Use the **same participant code every time**, not your real name. Pick the lighting and distance.
3. For every sign: press "Ghi 3 giây", wait for 3-2-1, hold the sign for 3 seconds. 15 takes per sign.
   Between takes move the hand a little: nearer, further, slightly tilted, another part of the frame.
4. For `khác` (other): relax, change pose all the time, move from one letter to another. This class is what stops the app from guessing between letters. The tone signs (sắc, huyền, hỏi, ngã, nặng) and trăng also belong here.
5. "Xuất file JSON", check the file is in Downloads, move it to `data/raw/`, then "Kết thúc buổi".

Takes survive a page reload, so a session can be paused. Forearm visible, plain background, 50 to 70 cm.

| Session | Change | Goes to |
|---|---|---|
| 1 to 5 | another day, lighting or distance each time | `data/raw/` |
| 6, recorded last | any | `data/final/` |

Do not look at results for session 6 until thresholds are settled. `data/raw/` and `data/final/` are git-ignored.

## Train

Needs [uv](https://docs.astral.sh/uv/) and Node 22.

```bash
npm run train -- data/raw/*.json
```

This writes `public/models/letters.json` (the app picks it up on reload) and `docs/results.md`. Two sessions are the minimum.

1. Read "Most confused pairs" and re-record those signs in the next session.
2. Read the threshold table and set `MIN_SIMILARITY` and `MIN_MARGIN` in `lib/compose.ts`.
3. Live test: 60 seconds with no sign must add 0 letters, then type a sentence.
4. Once, at the end:

```bash
npm run train -- data/raw/*.json --final data/final/*.json
```

## If someone else records

Send the deployed `/collect` link and this page. The page asks for consent, stores landmarks only (no video) and an anonymous code, and nothing leaves their browser until they send you the file. To withdraw they give you the code and you delete their file and retrain.
