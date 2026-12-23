"use client";

import { useEffect, useRef, useState } from "react";
import CameraStage from "./CameraStage";
import { HandGhost, Svg } from "./icons";
import alphabet from "@/data/alphabet.json";
import { classify, loadModel, type Model } from "@/lib/classify";
import { applyMark, initialState, insert, progress, step, type ComposeState, type Mark, type Sample } from "@/lib/compose";
import type { Frame } from "@/lib/dataset";
import { downloadFile } from "@/lib/download";

const DEV = process.env.NODE_ENV !== "production";
type Copy = "ok" | "fail" | null;

const MARK_KEYS: [Mark, string][] = [
  ["mũ", "Â"], ["trăng", "Ă"], ["móc", "Ơ"], ["sắc", "Á"], ["huyền", "À"], ["hỏi", "Ả"], ["ngã", "Ã"], ["nặng", "Ạ"],
];

export default function CameraView() {
  const holdBarRef = useRef<HTMLDivElement>(null);
  const docRef = useRef<HTMLDivElement>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [delegate, setDelegate] = useState<string | null>(null); // null while the camera is not running
  const [model, setModel] = useState<Model | null | "loading" | "error">("loading");
  const [stats, setStats] = useState({ fps: 0, ms: 0, lost: 0, hand: "—", seen: false });
  const [live, setLive] = useState<(Sample & { committed: boolean }) | null>(null);
  const [text, setText] = useState("");
  const [copied, setCopied] = useState<Copy>(null);
  // counters and hold logic live in a plain object: setState 30x/s would re-render for nothing
  const meter = useRef({
    lost: 0, win: 0, winMs: 0, winStart: 0, hand: "—", seen: false,
    c: initialState as ComposeState, key: null as string | null,
  });

  useEffect(() => {
    loadModel().then(setModel, () => setModel("error"));
  }, []);

  useEffect(() => {
    const m = meter.current;
    m.winStart = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      setStats({
        fps: Math.round((m.win * 1000) / (now - m.winStart)),
        ms: m.win ? +(m.winMs / m.win).toFixed(1) : 0,
        lost: m.lost,
        hand: m.hand,
        seen: m.seen,
      });
      setLive(m.c.cur && { ...m.c.cur, committed: m.c.committed });
      m.win = m.winMs = 0;
      m.winStart = now;
    }, 500);
    return () => clearInterval(timer);
  }, []);

  // dev-only stand-in for the classifier: hold a letter key to feed it into the same hold logic
  useEffect(() => {
    if (!DEV) return;
    const onKey = (down: boolean) => (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 || !/\p{L}/u.test(e.key)) return;
      meter.current.key = down ? e.key.toUpperCase() : null;
    };
    const kd = onKey(true);
    const ku = onKey(false);
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);
    return () => {
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
    };
  }, []);

  const trained = model !== null && typeof model === "object";

  const onFrame = (f: Frame) => {
    const m = meter.current;
    m.win++;
    m.winMs += f.ms;
    m.seen = !!f.hand;
    m.hand = !f.hand ? "—" : f.hand.left ? "trái" : "phải";
    if (!f.hand) m.lost++;

    let pred = trained && f.hand ? classify(model, f.hand, f.width, f.height) : null;
    if (DEV && m.key) pred = { letter: m.key, similarity: 1 };
    const { state, commit } = step(m.c, pred, f.t);
    m.c = state;
    if (commit) setText((t) => insert(t, commit));
    const bar = holdBarRef.current; // re-read: the element remounts when the camera restarts
    if (bar) bar.style.transform = `scaleX(${progress(state, f.t)})`;
  };

  useEffect(() => {
    const d = docRef.current;
    if (d) d.scrollTop = d.scrollHeight;
  }, [text, live?.letter]);
  useEffect(() => () => clearTimeout(copyTimer.current), []);

  const append = (c: string) => setText((t) => t + c);
  const backspace = () => setText((t) => [...t].slice(0, -1).join(""));
  // BOM: without it Windows Notepad may misread the diacritics
  const download = () => downloadFile("van-ban.txt", "text/plain;charset=utf-8", "\u{FEFF}" + text);
  const clear = () => {
    if (confirm("Xóa toàn bộ văn bản?")) setText("");
  };
  const copy = async () => {
    let result: Copy = "ok";
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      result = "fail"; // insecure context or permission denied
    }
    setCopied(result);
    clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopied(null), 2000);
  };

  const ready = delegate !== null;
  const empty = !text;
  const pending = ready && live && !live.committed ? live : null;
  const paragraphs = text.split("\n");
  const dash = (v: string | number) => (ready ? v : "—");

  return (
    <main className="h-dvh w-full overflow-hidden bg-panel">
      <div className="flex h-full w-full flex-col md:flex-row">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <header className="flex flex-none items-center gap-2 px-4 pt-3">
            <svg viewBox="0 0 128 128" width="24" height="24" aria-hidden>
              <rect width="128" height="128" rx="28" fill="#161617" stroke="#2a2a2c" strokeWidth="3" />
              <svg x="10" y="10" width="108" height="108" viewBox="-3 1 114 114" fill="none" strokeLinecap="round" strokeLinejoin="round">
                <path stroke="#fff" strokeWidth="6" d="M60 106 44 90 30 78 18 66 8 52M60 106 42 66 40 44 39 28 38 12M58 60 60 46 54 52 52 62M74 64 76 50 70 56 68 66M60 106 88 74 94 58 98 44 101 31M42 66 58 60 74 64 88 74" />
                <path stroke="#ffb020" strokeWidth="11" d="M60 106h.01M44 90h.01M30 78h.01M18 66h.01M8 52h.01M42 66h.01M40 44h.01M39 28h.01M38 12h.01M58 60h.01M60 46h.01M54 52h.01M52 62h.01M74 64h.01M76 50h.01M70 56h.01M68 66h.01M88 74h.01M94 58h.01M98 44h.01M101 31h.01" />
              </svg>
            </svg>
            <h1 className="text-base font-medium">Hand Sign</h1>
          </header>

          <div
            role="group"
            aria-label="Thông số kỹ thuật"
            className="mx-4 mb-2 mt-3 hidden h-9 flex-none items-center justify-start gap-4 self-stretch overflow-hidden whitespace-nowrap sm:flex rounded-xl bg-surface px-3 font-mono text-xs tabular-nums"
          >
            <Spec w="w-[8ch]" k="FPS" v={dash(stats.fps)} />
            <Divider />
            <Spec w="w-[15ch]" k="ms/khung" v={dash(stats.ms)} />
            <Divider />
            <Spec w="w-[12ch]" k="Mất tay" v={dash(stats.lost)} />
            <Divider />
            <Spec w="w-[9ch]" k="Tay" v={ready && stats.seen ? stats.hand : "—"} />
            <Divider />
            <Spec w="w-[13ch]" k="Bộ xử lý" v={delegate ?? "—"} />
          </div>

          <CameraStage onFrame={onFrame} onReady={setDelegate} guide={!stats.seen}>
            <div className="absolute bottom-3 left-4 flex items-center gap-3 rounded-xl bg-black/55 px-3 py-2">
              <span className="min-w-8 text-[32px] font-medium leading-9">{live?.letter ?? "–"}</span>
              <div className="text-xs leading-4 text-fg-2">
                {model === null && <p>Chưa có mô hình nhận dạng</p>}
                {model === "error" && <p>Không tải được mô hình chữ cái, hãy tải lại trang</p>}
                {DEV && live && <p className="font-mono">{Math.round(live.similarity * 100)}%</p>}
                <div className="mt-1 h-1 w-24 overflow-hidden rounded-sm bg-white/10">
                  <div ref={holdBarRef} className="h-1 origin-left scale-x-0 bg-amber" />
                </div>
              </div>
            </div>
          </CameraStage>

          <p className="flex-none px-4 pb-3 pt-2 text-xs text-fg-3">
            Demo chưa được người dùng ngôn ngữ ký hiệu kiểm duyệt, không phải công cụ dịch. Kết quả từ một người ký, chưa kiểm tra trên người khác. Hình tay theo{" "}
            <a href={alphabet.source.url} target="_blank" rel="noreferrer" className="underline">bảng chữ cái Thông tư 17/2020</a>.
            {DEV && " [dev] Giữ một phím chữ 1 giây để thay cho mô hình."}
          </p>
        </div>

        <section aria-label="Văn bản" className="flex h-[48dvh] w-full flex-none flex-col bg-surface shadow-[inset_0_1px_0_var(--color-line)] md:h-auto md:w-[400px] md:shadow-[inset_1px_0_0_var(--color-line)]">
          <div className="flex flex-none items-center gap-2 px-4 pt-3">
            <h2 className="text-base font-medium">Văn bản</h2>
            <span className="font-mono text-xs text-fg-3">{[...text].length} ký tự</span>
            <span className="ml-auto flex items-center gap-2 text-xs text-fg-2">
              <span className={`size-2 flex-none rounded-full ${ready && stats.seen ? "bg-amber" : "bg-fg-3"}`} />
              {ready && stats.seen ? "Đang theo dõi tay" : "Chưa theo dõi"}
            </span>
          </div>

          {empty && !pending ? (
            <div className="mx-4 mt-2 flex flex-1 flex-col items-center justify-center gap-2 rounded-xl bg-raised p-4 text-center">
              <HandGhost size={40} opacity={0.5} />
              <p className="text-sm font-medium">Văn bản còn trống</p>
              <p className="max-w-[240px] text-xs text-fg-2">Ký từng chữ cái, giữ 1 giây để thêm vào văn bản</p>
            </div>
          ) : (
            <div
              ref={docRef}
              role="textbox"
              aria-readonly="true"
              aria-multiline="true"
              aria-label="Văn bản đã soạn"
              aria-live="polite"
              className="mx-4 mt-2 min-h-0 flex-1 overflow-y-auto rounded-xl bg-raised p-4 text-base leading-6 tracking-[0.02em] whitespace-pre-wrap break-words"
            >
              {paragraphs.map((line, i) => {
                const last = i === paragraphs.length - 1;
                return (
                  <p key={i} className={`min-h-6 ${last ? "" : "mb-2 border-b border-white/[.06] pb-2"}`}>
                    {line}
                    {last && pending && (
                      <>
                        <span aria-hidden className="ml-0.5 inline-block h-6 min-w-4 rounded text-center align-bottom text-amber ring-1 ring-inset ring-amber/60">
                          {pending.letter}
                        </span>
                        <span aria-hidden className="ml-0.5 inline-block h-5 w-0.5 bg-amber align-bottom" />
                      </>
                    )}
                  </p>
                );
              })}
            </div>
          )}

          <div role="group" aria-label="Dấu cho chữ gần nhất" className="flex flex-none px-3 pt-1">
            {MARK_KEYS.map(([mark, sample]) => {
              const unusable = applyMark(text, mark) === text;
              return (
                <button
                  key={mark}
                  type="button"
                  title={`Dấu ${mark}`}
                  aria-label={`Dấu ${mark}`}
                  aria-disabled={unusable}
                  onClick={() => setText((t) => applyMark(t, mark))}
                  className={`h-11 min-w-0 flex-1 rounded-lg text-base text-fg-2 ${unusable ? "cursor-not-allowed opacity-40" : "hover:bg-white/[0.06]"}`}
                >
                  {sample}
                </button>
              );
            })}
          </div>

          <div role="toolbar" aria-label="Công cụ soạn văn bản" className="flex flex-none items-center px-3 pb-2 pt-1">
            <IconBtn label="Thêm khoảng trắng" disabled={empty} onClick={() => append(" ")}>
              <path d="M22 17v1c0 .5-.5 1-1 1H3c-.5 0-1-.5-1-1v-1" />
            </IconBtn>
            <IconBtn label="Xóa lùi" disabled={empty} onClick={backspace}>
              <path d="M20 5H9l-7 7 7 7h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2Z" />
              <path d="m12 9 6 6M18 9l-6 6" />
            </IconBtn>
            <IconBtn label="Xuống dòng" disabled={empty} onClick={() => append("\n")}>
              <path d="M20 4v7a4 4 0 0 1-4 4H4M9 10l-5 5 5 5" />
            </IconBtn>
            <IconBtn label="Xóa hết" disabled={empty} onClick={clear}>
              <path d="M3 6h18M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2M10 11v6M14 11v6" />
            </IconBtn>
            <span className="flex-1" />
            {copied && (
              <span role="status" className="mr-1 flex items-center gap-1 text-xs text-fg-2">
                {copied === "ok" ? (
                  <>
                    <Svg size={16}><path d="m5 12 5 5 9-10" /></Svg>
                    Đã sao chép
                  </>
                ) : (
                  "Không sao chép được"
                )}
              </span>
            )}
            <IconBtn label="Tải về .txt" disabled={empty} onClick={download}>
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" />
            </IconBtn>
            <IconBtn label="Sao chép" primary disabled={empty} onClick={copy}>
              <rect x="8" y="8" width="14" height="14" rx="2" />
              <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
            </IconBtn>
          </div>
        </section>
      </div>
    </main>
  );
}

// fixed-width cell sized for the longest value so the row never shifts
function Spec({ w, k, v }: { w: string; k: string; v: string | number }) {
  return (
    <span className={`${w} flex-none`}>
      <span className="text-fg-3">{k}</span> <span className="text-fg-2">{v}</span>
    </span>
  );
}

function Divider() {
  return <span aria-hidden className="h-4 w-px flex-none bg-line" />;
}

function IconBtn({ label, primary, disabled, onClick, children }: { label: string; primary?: boolean; disabled: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      // aria-disabled, not disabled: a natively disabled button drops keyboard focus to <body>
      aria-disabled={disabled}
      onClick={disabled ? undefined : onClick}
      className={`flex size-11 flex-none items-center justify-center rounded-lg transition-[background-color,transform] duration-100 motion-reduce:transition-none ${disabled ? "cursor-not-allowed opacity-40" : "hover:bg-white/[0.06] active:scale-[.98]"} ${primary ? "bg-amber text-panel hover:bg-amber" : "text-fg-2"}`}
    >
      <Svg size={20}>{children}</Svg>
    </button>
  );
}
