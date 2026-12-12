"use client";

import { useEffect, useRef, useState } from "react";
import { startCamera } from "@/lib/camera";
import { classify, classifierReady } from "@/lib/classify";

const HOLD_MS = 1000; // a letter enters the text after this long a stable hold
const MIN_SIMILARITY = 0.6; // below this a frame counts as "no sign"
// shortcut: fixed 150 ms grace for a flickering prediction, tune per model once real classifier noise is measured
const GRACE_MS = 150;

type Status = "loading" | "ready" | "denied" | "error" | "model" | "runtime";
type Letter = { letter: string; similarity: number };
type Copy = "ok" | "fail" | null;

const pct = (s: number) => `${Math.round(s * 100)}%`;

export default function CameraView() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const holdBarRef = useRef<HTMLDivElement>(null);
  const docRef = useRef<HTMLDivElement>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [attempt, setAttempt] = useState(0); // bump to restart camera + model
  const [status, setStatus] = useState<Status>("loading");
  const [stats, setStats] = useState({ fps: 0, ms: 0, lost: 0, hand: "-", seen: false });
  const [live, setLive] = useState<(Letter & { committed: boolean }) | null>(null);
  const [delegate, setDelegate] = useState("-");
  const [text, setText] = useState("");
  const [copied, setCopied] = useState<Copy>(null);

  useEffect(() => {
    const video = videoRef.current!;
    const canvas = canvasRef.current!;
    const ac = new AbortController();
    let cancelled = false;
    let raf = 0;
    let stopCam: (() => void) | undefined;
    let landmarker: { close(): void } | undefined;
    // counters and hold logic live in a plain object: setState 30x/s would re-render for nothing
    const m = {
      frames: 0, lost: 0, win: 0, winMs: 0, winStart: performance.now(), hand: "—", seen: false,
      cur: null as Letter | null, since: 0, committed: false, missSince: 0,
    };

    const timer = setInterval(() => {
      const now = performance.now();
      setStats({
        fps: Math.round((m.win * 1000) / (now - m.winStart)),
        ms: m.win ? +(m.winMs / m.win).toFixed(1) : 0,
        lost: m.lost,
        hand: m.hand,
        seen: m.seen,
      });
      setLive(m.cur && { ...m.cur, committed: m.committed });
      m.win = m.winMs = 0;
      m.winStart = now;
    }, 500);

    (async () => {
      let step: "camera" | "model" = "camera";
      try {
        const stop = await startCamera(video, ac.signal);
        if (!stop) return;
        stopCam = stop;
        step = "model";
        const { createLandmarker, DrawingUtils, HandLandmarker } = await import("@/lib/mediapipe");
        const { landmarker: lm, delegate } = await createLandmarker();
        if (cancelled) return lm.close();
        setDelegate(delegate);
        landmarker = lm;

        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext("2d")!;
        const draw = new DrawingUtils(ctx);
        let lastTime = -1;
        setStatus("ready");

        const loop = () => {
          raf = requestAnimationFrame(loop);
          try {
          // rAF can fire faster than the camera: skip if there is no new video frame
          if (video.readyState < 2 || video.currentTime === lastTime) return;
          lastTime = video.currentTime;

          const t0 = performance.now();
          const res = lm.detectForVideo(video, t0);
          m.winMs += performance.now() - t0;
          m.win++;
          m.frames++;

          ctx.clearRect(0, 0, canvas.width, canvas.height);
          const hand = res.landmarks[0];
          m.seen = !!hand;
          let pred: Letter | null = null;
          if (hand) {
            draw.drawConnectors(hand, HandLandmarker.HAND_CONNECTIONS, { color: "rgba(255,255,255,0.8)", lineWidth: 3 });
            draw.drawLandmarks(hand, { color: "#ffb020", radius: 3 });
            const h = res.handedness[0][0];
            m.hand = h.categoryName === "Left" ? "trái" : "phải";
            const p = classify(hand);
            if (p && p.similarity >= MIN_SIMILARITY) pred = p;
          } else {
            m.lost++;
            m.hand = "—";
          }

          // Hold: same letter continuously for HOLD_MS. A committed letter must be released
          // (hand lost or another letter) before it can repeat, so one hold never types twice.
          if (!pred) {
            m.missSince ||= t0;
            if (t0 - m.missSince >= GRACE_MS) {
              m.cur = null;
              m.committed = false;
            }
          } else if (!m.cur || m.cur.letter !== pred.letter) {
            m.missSince = 0;
            m.cur = pred;
            m.since = t0;
            m.committed = false;
          } else {
            m.missSince = 0;
            m.cur = pred;
            if (!m.committed && t0 - m.since >= HOLD_MS) {
              m.committed = true;
              setText((t) => t + pred.letter);
            }
          }
          const bar = holdBarRef.current; // re-read: the element remounts when status changes
          if (bar) bar.style.transform = `scaleX(${m.cur && !m.committed ? Math.min(1, (t0 - m.since) / HOLD_MS) : m.committed ? 1 : 0})`;
          } catch {
            cancelAnimationFrame(raf);
            stopCam?.(); // safe to repeat in cleanup
            setStatus("runtime");
          }
        };
        loop();
      } catch (e) {
        if (cancelled) return;
        if (step === "model") stopCam?.();
        setStatus(step === "model" ? "model" : e instanceof Error && e.name === "NotAllowedError" ? "denied" : "error");
      }
    })();

    return () => {
      cancelled = true;
      ac.abort();
      cancelAnimationFrame(raf);
      clearInterval(timer);
      landmarker?.close();
      stopCam?.();
    };
  }, [attempt]);

  useEffect(() => {
    const d = docRef.current;
    if (d) d.scrollTop = d.scrollHeight;
  }, [text, live?.letter]);
  useEffect(() => () => clearTimeout(copyTimer.current), []);

  const retry = () => {
    setStatus("loading");
    setAttempt((a) => a + 1);
  };
  const append = (c: string) => setText((t) => t + c);
  const backspace = () => setText((t) => [...t].slice(0, -1).join(""));
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "van-ban.txt";
    a.click();
    URL.revokeObjectURL(url);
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

  const ready = status === "ready";
  const empty = !text;
  const pending = live && !live.committed ? live : null;
  const btn = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors duration-100 motion-reduce:transition-none";
  const paragraphs = text.split("\n");
  const dash = (v: string | number) => (ready ? v : "—");

  return (
    <main className="h-dvh w-full overflow-hidden bg-panel">
      <div className="flex h-full w-full">
        <div className="flex min-w-0 flex-1 flex-col">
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
            className="mx-4 mb-2 mt-3 flex h-9 flex-none items-center justify-start gap-4 self-stretch overflow-hidden whitespace-nowrap rounded-xl bg-surface px-3 font-mono text-xs tabular-nums"
          >
            <Spec w="w-[8ch]" k="FPS" v={dash(stats.fps)} />
            <Divider />
            <Spec w="w-[15ch]" k="ms/khung" v={dash(stats.ms)} />
            <Divider />
            <Spec w="w-[12ch]" k="Mất tay" v={dash(stats.lost)} />
            <Divider />
            <Spec w="w-[9ch]" k="Tay" v={ready && stats.seen ? stats.hand : "—"} />
            <Divider />
            <Spec w="w-[13ch]" k="Bộ xử lý" v={dash(delegate)} />
          </div>

          <section aria-label="Camera" className="relative mx-4 min-h-0 flex-1 overflow-hidden rounded-2xl bg-surface">
            <div className={`absolute inset-0 -scale-x-100 ${ready ? "" : "invisible"}`}>
              <video ref={videoRef} playsInline muted className="absolute inset-0 h-full w-full object-contain opacity-60" />
              <canvas ref={canvasRef} className="absolute inset-0 h-full w-full object-contain" />
            </div>

            {status === "loading" && <Overlay status ghost title="Đang tải mô hình nhận diện" body="Khoảng 10 MB, chỉ tải lần đầu" />}
            {status === "denied" && (
              <Overlay
                status
                icon={<Svg size={24}><path d="M3 3l18 18" /><path d="M9 5h6l1.5 2H20a1 1 0 0 1 1 1v9M3 8v10a1 1 0 0 0 1 1h13" /></Svg>}
                title="Chưa có quyền dùng camera"
                body="Bấm ổ khóa cạnh thanh địa chỉ, chọn Camera, rồi Cho phép. Video chỉ xử lý trên máy bạn."
              >
                <Retry onClick={retry} btn={btn} />
              </Overlay>
            )}
            {status === "error" && (
              <Overlay
                status
                danger
                icon={ALERT}
                title="Không bật được camera"
                body="Camera đang được ứng dụng khác dùng, hoặc không tìm thấy. Đóng ứng dụng đó rồi thử lại."
              >
                <Retry onClick={retry} btn={btn} />
                <button type="button" onClick={() => location.reload()} className={`${btn} text-fg ring-1 ring-inset ring-white/15`}>
                  Tải lại trang
                </button>
              </Overlay>
            )}
            {status === "runtime" && (
              <Overlay status danger icon={ALERT} title="Nhận diện bị gián đoạn" body="Có lỗi khi xử lý hình từ camera. Thử lại để khởi động lại.">
                <Retry onClick={retry} btn={btn} />
              </Overlay>
            )}
            {status === "model" && (
              <Overlay status danger icon={ALERT} title="Không tải được mô hình nhận diện" body="Kiểm tra kết nối hoặc dung lượng trống rồi thử lại.">
                <Retry onClick={retry} btn={btn} />
              </Overlay>
            )}
            {ready && !stats.seen && <Overlay guide chip title="Đưa tay vào khung" body="Cách camera 50–70 cm, thấy rõ cẳng tay, nền đơn giản" />}

            {ready && (
              <div className="absolute bottom-3 left-4 flex items-center gap-3 rounded-xl bg-black/55 px-3 py-2">
                <span className="min-w-8 text-[32px] font-medium leading-9">{live?.letter ?? "–"}</span>
                <div className="text-xs leading-4">
                  {live ? (
                    <p className="font-mono text-sim">giống {pct(live.similarity)}</p>
                  ) : (
                    !classifierReady && <p className="text-fg-2">Chưa có mô hình chữ cái</p>
                  )}
                  <div className="mt-1 h-1 w-24 overflow-hidden rounded-sm bg-white/10">
                    <div ref={holdBarRef} className="h-1 origin-left bg-amber" />
                  </div>
                </div>
              </div>
            )}
          </section>

          <p className="flex-none px-4 pb-3 pt-2 text-xs text-fg-3">
            Demo chưa kiểm duyệt, VSL miền Nam, không phải công cụ dịch. Kết quả từ một người ký, chưa kiểm tra trên người khác.
          </p>
        </div>

        <section aria-label="Văn bản" className="flex w-[400px] flex-none flex-col bg-surface shadow-[inset_1px_0_0_var(--color-line)]">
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
            <IconBtn label="Xóa hết" disabled={empty} onClick={() => setText("")}>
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

const ALERT = (
  <Svg size={24}>
    <path d="M12 4 3 20h18z" />
    <path d="M12 10v4M12 17h.01" />
  </Svg>
);

function Overlay({ title, body, danger, status, icon, ghost, guide, chip, children }: {
  title: string; body?: string; danger?: boolean; status?: boolean; icon?: React.ReactNode; ghost?: boolean; guide?: boolean; chip?: boolean; children?: React.ReactNode;
}) {
  return (
    <div role={status ? "status" : undefined} className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
      {guide && (
        <div aria-hidden className="pointer-events-none absolute inset-x-[22%] inset-y-[15%]">
          {["left-0 top-0 border-l border-t rounded-tl-lg", "right-0 top-0 border-r border-t rounded-tr-lg", "left-0 bottom-0 border-l border-b rounded-bl-lg", "right-0 bottom-0 border-r border-b rounded-br-lg"].map((c) => (
            <span key={c} className={`absolute size-6 border-amber/70 ${c}`} />
          ))}
        </div>
      )}
      {ghost && <HandGhost size={151} opacity={0.3} />}
      {icon && <span className={danger ? "text-danger" : "text-fg-2"}>{icon}</span>}
      {chip ? (
        <div className="relative flex flex-col gap-1 rounded-xl bg-black/55 px-3 py-2">
          <p className="text-base font-medium">{title}</p>
          {body && <p className="text-sm text-fg-2">{body}</p>}
        </div>
      ) : (
        <>
          <p className={children ? "text-xl font-medium" : "text-base font-medium"}>{title}</p>
          {body && <p className="max-w-80 text-sm text-fg-2">{body}</p>}
        </>
      )}
      {children && <div className="flex gap-2">{children}</div>}
    </div>
  );
}

function Retry({ onClick, btn }: { onClick: () => void; btn: string }) {
  return (
    <button type="button" onClick={onClick} className={`${btn} bg-fg text-panel`}>
      <Svg size={16}>
        <path d="M20 5v5h-5M4 19v-5h5" />
        <path d="M5.5 9A7 7 0 0 1 18 7l2 3M18.5 15A7 7 0 0 1 6 17l-2-3" />
      </Svg>
      Thử lại
    </button>
  );
}

function Svg({ size, children }: { size: number; children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="flex-none">
      {children}
    </svg>
  );
}

function HandGhost({ size, opacity }: { size: number; opacity: number }) {
  return (
    <svg viewBox="-3 1 114 114" width={size} height={size} fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ opacity }}>
      <path stroke="#fff" strokeWidth="1.6" d="M60 106 44 90 30 78 18 66 8 52M60 106 42 66 40 44 39 28 38 12M58 60 60 46 54 52 52 62M74 64 76 50 70 56 68 66M60 106 88 74 94 58 98 44 101 31M42 66 58 60 74 64 88 74" />
    </svg>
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
