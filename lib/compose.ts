// Hold-to-commit rules for fingerspelling. Pure: state in, state out, no DOM, no React.
// Time `t` is video.currentTime in ms, so a slow frame rate never shortens or stretches a hold.
export const HOLD_MS = 1000; // same letter this long to commit
export const MIN_SIMILARITY = 0.6; // top-1 probability floor
export const MIN_MARGIN = 0.2; // top-1 minus top-2
// shortcut: fixed 150 ms grace for a flickering prediction, tune per model once real classifier noise is measured
export const GRACE_MS = 150;
// no frames for this long (hidden tab, blocking dialog): nobody saw the hand, so the hold cannot continue
export const MAX_GAP_MS = 500;

export type Sample = { letter: string; similarity: number; second?: number };
export type ComposeState = {
  cur: Sample | null;
  since: number;
  committed: boolean; // released before it may commit again
  missSince: number | null;
  last: number; // time of the previous frame
};

export const initialState: ComposeState = { cur: null, since: 0, committed: false, missSince: null, last: 0 };

const accepted = (p: Sample) => p.similarity >= MIN_SIMILARITY && p.similarity - (p.second ?? 0) >= MIN_MARGIN;

/** One frame. `p` is the classifier output, or null for no hand / no prediction. Returns the committed letter, if any. */
export function step(prev: ComposeState, p: Sample | null, t: number): { state: ComposeState; commit: string | null } {
  // t also goes backwards when the camera restarts
  const gap = t < prev.last || t - prev.last > MAX_GAP_MS;
  const s = { ...(gap ? initialState : prev), last: t };
  if (!p || !accepted(p)) {
    const missSince = s.missSince ?? t;
    // a short dropout keeps the hold alive; only a long one is a release
    if (t - missSince < GRACE_MS) return { state: { ...s, missSince }, commit: null };
    return { state: { ...initialState, missSince, last: t }, commit: null };
  }
  if (!s.cur || s.cur.letter !== p.letter) {
    return { state: { cur: p, since: t, committed: false, missSince: null, last: t }, commit: null };
  }
  const due = !s.committed && t - s.since >= HOLD_MS;
  return { state: { ...s, cur: p, committed: s.committed || due, missSince: null }, commit: due ? p.letter : null };
}

/** 0..1 fill of the hold bar. */
export function progress(s: ComposeState, t: number) {
  if (!s.cur) return 0;
  return s.committed ? 1 : Math.min(1, (t - s.since) / HOLD_MS);
}

// combining characters, and the base letters each may sit on
const MARKS = {
  mũ: { char: "\u{302}", on: "AEO" },
  trăng: { char: "\u{306}", on: "A" },
  móc: { char: "\u{31B}", on: "OU" },
  sắc: { char: "\u{301}", on: "AEIOUY" },
  huyền: { char: "\u{300}", on: "AEIOUY" },
  hỏi: { char: "\u{309}", on: "AEIOUY" },
  ngã: { char: "\u{303}", on: "AEIOUY" },
  nặng: { char: "\u{323}", on: "AEIOUY" },
};
export type Mark = keyof typeof MARKS;
const SHAPES = MARKS.mũ.char + MARKS.trăng.char + MARKS.móc.char; // a letter holds one of these plus one tone

/**
 * Puts a mark on the last letter of the current word that can carry it ("TOAN" + sắc -> "TOÁN"),
 * replacing a mark of the same kind. The same mark again removes it. No such letter: text unchanged.
 */
export function applyMark(text: string, mark: Mark) {
  const { char, on } = MARKS[mark];
  const chars = [...text.normalize("NFC")];
  for (let i = chars.length - 1; i >= 0 && /\p{L}/u.test(chars[i]); i--) {
    const [base, ...marks] = chars[i].normalize("NFD");
    if (!on.includes(base.toUpperCase())) continue;
    const isShape = SHAPES.includes(char);
    const kept = marks.filter((m) => SHAPES.includes(m) !== isShape).join("");
    const added = marks.includes(char) ? "" : char;
    chars[i] = (base + (isShape ? added + kept : kept + added)).normalize("NFC"); // NFC needs the shape before the tone
    return chars.join("");
  }
  return text;
}

/** Adds a committed sign: mark signs change the previous letter, everything else is appended. */
export const insert = (text: string, sign: string) =>
  Object.hasOwn(MARKS, sign) ? applyMark(text, sign as Mark) : text + sign;
