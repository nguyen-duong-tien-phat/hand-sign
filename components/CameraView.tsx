"use client";

import { useEffect, useRef, useState } from "react";
import { startCamera } from "@/lib/camera";

const JITTER_MS = 10_000;

type Take = { start: number; frames: { x: number; y: number }[][]; total: number };

export default function CameraView() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const take = useRef<Take | null>(null);
  const handSeen = useRef(false); // was a hand in the latest frame? read by the measure button
  const [status, setStatus] = useState("Đang khởi động camera và model…");
  const [stats, setStats] = useState({ fps: 0, ms: 0, lost: 0, frames: 0, hand: "-" });
  const [jitter, setJitter] = useState("");
  const [delegate, setDelegate] = useState("-");
  const [remaining, setRemaining] = useState<number | null>(null); // seconds left in a jitter take
  const [ratio, setRatio] = useState(16 / 9);

  useEffect(() => {
    const video = videoRef.current!;
    const canvas = canvasRef.current!;
    const ac = new AbortController();
    let cancelled = false;
    let raf = 0;
    let stopCam: (() => void) | undefined;
    let landmarker: { close(): void } | undefined;
    // counters live in a plain object: updating React state 30x/s would re-render for nothing
    const m = { frames: 0, lost: 0, win: 0, winMs: 0, winStart: performance.now(), hand: "-" };

    const timer = setInterval(() => {
      const now = performance.now();
      const t = take.current;
      setRemaining(t ? Math.max(0, Math.ceil((JITTER_MS - (now - t.start)) / 1000)) : null);
      setStats({
        fps: Math.round((m.win * 1000) / (now - m.winStart)),
        ms: m.win ? +(m.winMs / m.win).toFixed(1) : 0,
        lost: m.lost,
        frames: m.frames,
        hand: m.hand,
      });
      m.win = m.winMs = 0;
      m.winStart = now;
    }, 500);

    (async () => {
      try {
        const stop = await startCamera(video, ac.signal);
        if (!stop) return;
        stopCam = stop;
        const { createLandmarker, DrawingUtils, HandLandmarker } = await import("@/lib/mediapipe");
        const { landmarker: lm, delegate } = await createLandmarker();
        if (cancelled) return lm.close();
        setDelegate(delegate);
        landmarker = lm;

        setRatio(video.videoWidth / video.videoHeight);
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext("2d")!;
        const draw = new DrawingUtils(ctx);
        let lastTime = -1;
        setStatus("");

        const loop = () => {
          raf = requestAnimationFrame(loop);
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
          handSeen.current = !!hand;
          if (hand) {
            draw.drawConnectors(hand, HandLandmarker.HAND_CONNECTIONS, { color: "#22d3ee", lineWidth: 3 });
            draw.drawLandmarks(hand, { color: "#f43f5e", radius: 3 });
            const h = res.handedness[0][0];
            m.hand = `${h.categoryName} (${h.score.toFixed(2)})`;
          } else {
            m.lost++;
            m.hand = "không thấy tay";
          }

          const t = take.current;
          if (t) {
            t.total++;
            if (hand) t.frames.push(hand.map(({ x, y }) => ({ x, y })));
            if (performance.now() - t.start >= JITTER_MS) {
              take.current = null;
              setRemaining(null);
              setJitter(summarize(t, canvas.width, canvas.height));
            }
          }
        };
        loop();
      } catch (e) {
        if (cancelled) return;
        const name = e instanceof Error ? e.name : "";
        setStatus(
          name === "NotAllowedError" ? "Chưa cấp quyền camera. Cho phép camera trong trình duyệt rồi tải lại trang."
          : name === "NotFoundError" ? "Không tìm thấy camera."
          : `Lỗi: ${e instanceof Error ? e.message : String(e)}`,
        );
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
  }, []);

  const glass = "rounded-xl bg-black/85 text-white shadow-lg ring-1 ring-white/15";
  return (
    <main className="fixed inset-0 flex items-center justify-center bg-black">
      {/* video fits the screen; the box takes the camera's real aspect ratio so the canvas overlay lines up */}
      <div
        className="relative -scale-x-100"
        style={{ aspectRatio: ratio, width: `min(100dvw, 100dvh * ${ratio})` }}
      >
        {/* mirrored like a selfie; the canvas holds raw (unmirrored) coordinates and is flipped by the same wrapper */}
        <video ref={videoRef} playsInline muted className="block h-full w-full" />
        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      </div>

      <h1 className="sr-only">Hand Sign</h1>
      <aside className={`${glass} absolute right-3 top-3 flex w-64 flex-col gap-3 p-4 font-mono sm:right-4 sm:top-4`}>
        <dl className="flex flex-col gap-1.5">
          <Stat k="FPS" v={stats.fps} />
          <Stat k="ms/khung" v={stats.ms} />
          <Stat k="mất tay" v={`${stats.lost}/${stats.frames}`} />
          <Stat k="tay" v={stats.hand} />
          <Stat k="chạy trên" v={delegate} />
        </dl>
        <button
          className="rounded-full bg-white px-4 py-2 text-sm font-medium text-black hover:bg-zinc-200 disabled:opacity-50"
          disabled={remaining !== null}
          onClick={() => {
            if (!handSeen.current) {
              setJitter("Chưa thấy tay. Đưa tay ra trước camera rồi bấm lại.");
              return;
            }
            setJitter("");
            setRemaining(JITTER_MS / 1000);
            take.current = { start: performance.now(), frames: [], total: 0 };
          }}
        >
          {remaining === null ? "Đo jitter" : "Đang đo… giữ tay yên"}
        </button>
        {/* result of the last take; cleared when a new one starts */}
        {jitter && <pre className="whitespace-pre-wrap border-t border-white/15 pt-3 text-sm">{jitter}</pre>}
      </aside>

      {status && (
        <p className={`${glass} absolute left-1/2 top-1/2 max-w-sm -translate-x-1/2 -translate-y-1/2 px-5 py-3 text-center`}>
          {status}
        </p>
      )}

      {remaining !== null && (
        <p className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-9xl font-bold text-white drop-shadow-lg">
          {remaining}
        </p>
      )}
    </main>
  );
}

function Stat({ k, v }: { k: string; v: string | number }) {
  return (
    <div className="flex items-baseline justify-between gap-6">
      <dt className="text-sm text-zinc-300">{k}</dt>
      <dd className="text-base font-semibold tabular-nums">{v}</dd>
    </div>
  );
}

// Jitter = per-landmark std-dev of position while the hand is held still, in pixels.
function summarize(t: Take, w: number, h: number) {
  const n = t.frames.length;
  if (n < 2) return "Không đủ khung có tay để đo.";
  const std = Array.from({ length: 21 }, (_, i) => {
    const xs = t.frames.map((f) => f[i].x * w);
    const ys = t.frames.map((f) => f[i].y * h);
    return Math.hypot(sd(xs), sd(ys));
  });
  const mean = std.reduce((a, b) => a + b) / 21;
  const lost = t.total - n;
  const max = Math.max(...std);
  return [
    `Jitter (std, px @ ${w}x${h})`,
    `trung bình ${mean.toFixed(2)}`,
    `lớn nhất ${max.toFixed(2)} (điểm #${std.indexOf(max)})`,
    `${t.total} khung, mất tay ${lost} (${((lost / t.total) * 100).toFixed(1)}%)`,
  ].join("\n");
}

function sd(a: number[]) {
  const mu = a.reduce((x, y) => x + y) / a.length;
  return Math.sqrt(a.reduce((s, v) => s + (v - mu) ** 2, 0) / a.length);
}
