# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["numpy>=2,<3", "scikit-learn>=1.6,<2"]
# ///
"""Train the letter classifier on files exported from /collect.

    npm run train -- data/raw/*.json                          # tune: leave-one-session-out
    npm run train -- data/raw/*.json --final data/final/*.json  # once, at the very end

Writes public/models/letters.json (weights) and docs/results.md (metrics). Every split is by
session (or person), never by frame: frames of one take are near-duplicates.
"""

import argparse
import json
import subprocess
import sys
import tempfile
import warnings
from collections import Counter
from pathlib import Path

import numpy as np
from sklearn.exceptions import ConvergenceWarning
from sklearn.metrics import confusion_matrix, f1_score, recall_score
from sklearn.model_selection import KFold, LeaveOneGroupOut
from sklearn.neighbors import KNeighborsClassifier
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

ROOT = Path(__file__).resolve().parent.parent
LABELS = [s["id"] for s in json.loads((ROOT / "data/alphabet.json").read_text("utf-8"))["signs"]] + ["other"]
STRIDE = 3  # use every 3rd recorded frame (~5 per second)
SEED = 0
MAX_BYTES = 100_000


def load(paths):
    """Files may come from other people, so check them before use."""
    d = {k: [] for k in ("image", "world", "size", "left", "y", "session", "person")}
    seen = set()
    for path in paths:
        try:
            data = json.loads(Path(path).read_text("utf-8"))
            if data["version"] != 1:
                raise ValueError(f"unknown version {data['version']}")
            sid, person = data["session"]["id"], data["session"]["participant"]
            if sid in seen:
                raise ValueError(f"session {sid} was already loaded from another file")
            seen.add(sid)
            for take in data["takes"]:
                if take["sign"] not in LABELS:
                    raise ValueError(f"unknown sign {take['sign']!r}")
                for f in take["frames"][::STRIDE]:
                    if len(f["image"]) != 63 or len(f["world"]) != 63 or not np.isfinite(f["image"] + f["world"]).all():
                        raise ValueError(f"bad landmarks in a {take['sign']!r} take")
                    for k, v in (
                        ("image", f["image"]), ("world", f["world"]), ("size", (take["width"], take["height"])),
                        ("left", bool(f["left"])), ("y", take["sign"]), ("session", sid), ("person", person),
                    ):
                        d[k].append(v)
        except (OSError, KeyError, TypeError, ValueError) as e:
            sys.exit(f"{path}: {e!r}")
    if not d["y"]:
        sys.exit("no frames in the given files")
    return {k: np.array(v) for k, v in d.items()}


def take_rows(d, rows):
    return {k: v[rows] for k, v in d.items()}


def features(d, kind):
    """Same maths as features() in lib/features.ts."""
    p = d[kind].reshape(-1, 21, 3).astype(float)
    if kind == "image":
        w, h = d["size"][:, 0], d["size"][:, 1]
        p = p * np.stack([w, h, w], axis=1)[:, None, :]  # z is on the same scale as x
    p = p - p[:, :1]
    size = np.linalg.norm(p[:, 9], axis=1)
    p = p / np.maximum(size, 1e-6)[:, None, None]
    p[d["left"], :, 0] *= -1
    return p.reshape(-1, 63)


def augment(X, y, rng, copies=2):
    """Small in-plane rotations plus noise. No scaling or mirroring: normalisation already removes both."""
    out = [X]
    for _ in range(copies):
        a = rng.uniform(-np.pi / 12, np.pi / 12, len(X))
        p = X.reshape(-1, 21, 3).copy()
        x, v = p[:, :, 0].copy(), p[:, :, 1].copy()
        c, s = np.cos(a)[:, None], np.sin(a)[:, None]
        p[:, :, 0], p[:, :, 1] = c * x - s * v, s * x + c * v
        out.append((p + rng.normal(0, 0.02, p.shape)).reshape(-1, 63))
    return np.concatenate(out), np.tile(y, copies + 1)


def fit(name, X, y):
    if name == "knn":
        return KNeighborsClassifier(5).fit(X, y)
    X, y = augment(X, y, np.random.default_rng(SEED))
    model = make_pipeline(StandardScaler(), MLPClassifier((64, 32), alpha=1e-3, batch_size=256, max_iter=30, random_state=SEED))
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", ConvergenceWarning)  # a fixed 30 epochs is the intended stop
        return model.fit(X, y)


def proba(model, X, labels):
    """Columns in `labels` order, 0 for a class the training fold never saw."""
    out = np.zeros((len(X), len(labels)))
    out[:, [labels.index(c) for c in model.classes_]] = model.predict_proba(X)
    return out


def cross_validate(name, X, y, labels, splits):
    P = np.zeros((len(X), len(labels)))
    folds = []
    for train, test in splits:
        P[test] = proba(fit(name, X[train], y[train]), X[test], labels)
        folds.append(macro_f1(y[test], P[test], labels))
    return P, folds


def macro_f1(y, P, labels):
    # only classes that occur in y: a session may not contain every sign
    return f1_score(y, np.array(labels)[P.argmax(1)], labels=sorted(set(y)), average="macro", zero_division=0)


def export(model, kind):
    scaler, mlp = model[0], model[1]
    W, b = [w.copy() for w in mlp.coefs_], [v.copy() for v in mlp.intercepts_]
    # fold the scaler into layer 0 so the browser needs no extra step
    b[0] -= (scaler.mean_ / scaler.scale_) @ W[0]
    W[0] /= scaler.scale_[:, None]
    short = lambda a: [short(r) for r in a] if a.ndim > 1 else [float(f"{v:.6g}") for v in a]
    return {"input": kind, "labels": list(mlp.classes_), "layers": [{"w": short(w), "b": short(v)} for w, v in zip(W, b)]}


def check_parity(model_json, model, d, kind):
    """The browser code must give the same probabilities as sklearn on 50 real frames."""
    rows = np.random.default_rng(SEED).choice(len(d["y"]), min(50, len(d["y"])), replace=False)
    s = take_rows(d, rows)
    expected = model.predict_proba(features(s, kind))
    frames = [
        {"width": int(w), "height": int(h), "hand": {"left": bool(l), "image": i.tolist(), "world": o.tolist()}, "p": p.tolist()}
        for (w, h), l, i, o, p in zip(s["size"], s["left"], s["image"], s["world"], expected)
    ]
    with tempfile.NamedTemporaryFile("w", suffix=".json", encoding="utf-8") as f:
        json.dump({"model": model_json, "frames": frames}, f)
        f.flush()
        subprocess.run(["node", "--experimental-strip-types", "--no-warnings", str(ROOT / "scripts/parity.mts"), f.name], check=True)


def threshold_table(y, P, labels):
    """How the hold rules in lib/compose.ts would treat single frames at different thresholds."""
    top2 = np.sort(P, axis=1)[:, -2:]
    pred = np.array(labels)[P.argmax(1)]
    letter = y != "other"
    lines = ["| MIN_SIMILARITY | MIN_MARGIN | letters accepted and right | letters accepted but wrong | `other` taken for a letter |", "|---|---|---|---|---|"]
    for sim in (0.5, 0.6, 0.7, 0.8, 0.9):
        for margin in (0.2, 0.4):
            ok = (top2[:, 1] >= sim) & (top2[:, 1] - top2[:, 0] >= margin) & (pred != "other")
            other = f"{(ok & ~letter).sum() / (~letter).sum():.1%}" if (~letter).any() else "-"
            lines.append(f"| {sim} | {margin} | {(ok & letter & (pred == y)).sum() / letter.sum():.1%} | {(ok & letter & (pred != y)).sum() / letter.sum():.1%} | {other} |")
    return lines


def confusion(y, P, labels):
    pred = np.array(labels)[P.argmax(1)]
    M = confusion_matrix(y, pred, labels=labels)
    pairs = sorted(((M[i, j], labels[i], labels[j]) for i in range(len(labels)) for j in range(len(labels)) if i != j and M[i, j]), reverse=True)[:10]
    recall = recall_score(y, pred, labels=labels, average=None, zero_division=0)
    n = M.sum(1)
    return [
        "### Most confused pairs", "",
        *([f"- {a} read as {b}: {c} of {n[labels.index(a)]} frames" for c, a, b in pairs] or ["- none"]), "",
        "### Recall per class", "", "| Sign | Recall | Frames |", "|---|---|---|",
        *[f"| {l} | {r:.1%} | {c} |" for l, r, c in zip(labels, recall, n)], "",
        "<details><summary>Confusion matrix (rows: signed, columns: predicted)</summary>", "",
        "| | " + " | ".join(labels) + " |", "|---" * (len(labels) + 1) + "|",
        *[f"| **{l}** | " + " | ".join(str(v) if v else "" for v in row) + " |" for l, row in zip(labels, M)], "", "</details>", "",
    ]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("files", nargs="+", help="tuning sessions")
    ap.add_argument("--final", nargs="+", default=[], help="held-out session(s): never used to choose or tune anything")
    ap.add_argument("--out", type=Path, default=ROOT / "public/models/letters.json")
    ap.add_argument("--results", type=Path, default=ROOT / "docs/results.md")
    args = ap.parse_args()

    d = load(args.files)
    final = load(args.final) if args.final else None
    y, sessions, people = d["y"], sorted(set(d["session"])), sorted(set(d["person"]))
    if len(sessions) < 2:
        sys.exit("need at least 2 sessions: with one there is nothing honest to test on")
    if final and set(final["session"]) & set(sessions):
        sys.exit("a --final session is also in the tuning files")
    labels = [l for l in LABELS if l in set(y)]
    if len(labels) < 3:
        sys.exit("need at least 3 classes")  # with 2, sklearn exports one output instead of a softmax
    per_sign = Counter(l for l, _ in set(zip(y, d["session"])))
    for l in LABELS:
        if per_sign[l] < 2:
            print(f"warning: {l!r} is in {per_sign[l]} session(s), its score means nothing", file=sys.stderr)

    X = {k: features(d, k) for k in ("image", "world")}
    by_session = list(LeaveOneGroupOut().split(y, groups=d["session"]))
    rows, best = [], None
    for kind in X:
        for name in ("knn", "mlp"):
            P, folds = cross_validate(name, X[kind], y, labels, by_session)
            score = macro_f1(y, P, labels)
            print(f"{name} {kind}: macro-F1 {score:.3f}")
            rows.append(f"| {name.upper()} | {kind} | {score:.3f} | {min(folds):.3f} to {max(folds):.3f} |")
            if name == "mlp" and (best is None or score > best[0]):
                best = (score, kind, P)
    _, kind, P = best

    random_P, _ = cross_validate("mlp", X[kind], y, labels, KFold(5, shuffle=True, random_state=SEED).split(y))
    model = fit("mlp", X[kind], y)
    model_json = export(model, kind)
    check_parity(model_json, model, d, kind)

    everyone = people if final is None else sorted(set(people) | set(final["person"]))
    who = "one signer, not tested on other people" if len(everyone) == 1 else f"{len(everyone)} signers, too few to claim it works for other people" if len(everyone) < 3 else f"{len(everyone)} signers"
    out = [
        "# Results", "", "Generated by `scripts/train.py`, do not edit by hand.", "",
        f"**{who}.** The signs follow a printed chart and have not been reviewed by a sign language user.", "",
        f"{len(sessions)} tuning sessions, {len(y)} frames (every {STRIDE}rd recorded frame), {len(labels)} classes.", "",
        "## Leave-one-session-out", "", "| Model | Landmarks | Macro-F1 | Range over sessions |", "|---|---|---|---|", *rows, "",
        f"Shipped: MLP on {kind} landmarks, retrained on all tuning sessions.", "",
        f"The same MLP with a random frame split scores {macro_f1(y, random_P, labels):.3f}. That number is inflated by near-duplicate frames and is shown only for comparison.", "",
    ]
    if len(people) >= 3:
        lopo, folds = cross_validate("mlp", X[kind], y, labels, LeaveOneGroupOut().split(y, groups=d["person"]))
        out += ["## Leave-one-person-out", "", f"Macro-F1 {macro_f1(y, lopo, labels):.3f}, per person {min(folds):.3f} to {max(folds):.3f}.", ""]
    out += ["## Final held-out session", ""]
    if final:
        unknown = set(final["y"]) - set(labels)
        if unknown:
            sys.exit(f"--final contains signs the model never saw: {sorted(unknown)}")
        F = proba(model, features(final, kind), labels)
        out += [f"Macro-F1 {macro_f1(final['y'], F, labels):.3f} on {len(set(final['session']))} session(s), {len(final['y'])} frames, never used for tuning.", ""]
    else:
        out += ["Not run yet.", ""]
    out += ["## Errors (leave-one-session-out)", "", *confusion(y, P, labels), "## Thresholds, single frames (leave-one-session-out)", "", *threshold_table(y, P, labels), ""]

    text = json.dumps(model_json, ensure_ascii=False, separators=(",", ":"))
    if len(text.encode()) > MAX_BYTES:
        sys.exit(f"model is {len(text.encode())} bytes, limit is {MAX_BYTES}")
    args.out.write_text(text + "\n", "utf-8")
    args.results.write_text("\n".join(out), "utf-8")
    print(f"wrote {args.out} ({len(text.encode()) // 1000} KB) and {args.results}")


if __name__ == "__main__":
    main()
