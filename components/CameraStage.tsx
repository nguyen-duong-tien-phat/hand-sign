"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import { startCamera } from "@/lib/camera";
import type { Frame } from "@/lib/dataset";
import { HandGhost, Svg } from "./icons";

type Status = "loading" | "ready" | "denied" | "error" | "model" | "runtime";

const btn = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors duration-100 motion-reduce:transition-none";
const flat = (points: NormalizedLandmark[]) => points.flatMap((p) => [p.x, p.y, p.z]);

/**
 * Webcam + hand landmarks + skeleton overlay, with its own loading and error screens.
 * `onReady` gets the delegate once running, null when it stops. `children` show only while running.
 */
export default function CameraStage({ onFrame, onReady, guide, children }: {
  onFrame: (f: Frame) => void; onReady: (delegate: string | null) => void; guide: boolean; children?: React.ReactNode;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [attempt, setAttempt] = useState(0); // bump to restart camera + model
  const [status, setStatus] = useState<Status>("loading");
  const emitFrame = useEffectEvent(onFrame);
  const emitReady = useEffectEvent(onReady);

  useEffect(() => {
    const video = videoRef.current!;
    const canvas = canvasRef.current!;
    const ac = new AbortController();
    let cancelled = false;
    let raf = 0;
    let stopCam: (() => void) | undefined;
    let landmarker: { close(): void } | undefined;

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
        landmarker = lm;

        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext("2d")!;
        const draw = new DrawingUtils(ctx);
        let lastTime = -1;
        setStatus("ready");
        emitReady(delegate);

        const loop = () => {
          raf = requestAnimationFrame(loop);
          // rAF can fire faster than the camera: skip if there is no new video frame
          if (video.readyState < 2 || video.currentTime === lastTime) return;
          lastTime = video.currentTime;
          try {
            const t0 = performance.now();
            const res = lm.detectForVideo(video, t0);
            const ms = performance.now() - t0;

            ctx.clearRect(0, 0, canvas.width, canvas.height);
            const points = res.landmarks[0];
            if (points) {
              draw.drawConnectors(points, HandLandmarker.HAND_CONNECTIONS, { color: "rgba(255,255,255,0.8)", lineWidth: 3 });
              draw.drawLandmarks(points, { color: "#ffb020", radius: 3 });
            }
            const side = res.handedness[0]?.[0];
            emitFrame({
              t: lastTime * 1000,
              ms,
              width: video.videoWidth,
              height: video.videoHeight,
              hand: points ? { left: side.categoryName === "Left", image: flat(points), world: flat(res.worldLandmarks[0]) } : null,
              score: side?.score ?? 0,
            });
          } catch {
            cancelAnimationFrame(raf);
            stopCam?.(); // safe to repeat in cleanup
            setStatus("runtime");
            emitReady(null);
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
      landmarker?.close();
      stopCam?.();
    };
  }, [attempt]);

  const retry = () => {
    setStatus("loading");
    setAttempt((a) => a + 1);
  };
  const ready = status === "ready";

  return (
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
          <Retry onClick={retry} />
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
          <Retry onClick={retry} />
          <button type="button" onClick={() => location.reload()} className={`${btn} text-fg ring-1 ring-inset ring-white/15`}>
            Tải lại trang
          </button>
        </Overlay>
      )}
      {status === "runtime" && (
        <Overlay status danger icon={ALERT} title="Nhận diện bị gián đoạn" body="Có lỗi khi xử lý hình từ camera. Thử lại để khởi động lại.">
          <Retry onClick={retry} />
        </Overlay>
      )}
      {status === "model" && (
        <Overlay status danger icon={ALERT} title="Không tải được mô hình nhận diện" body="Kiểm tra kết nối hoặc dung lượng trống rồi thử lại.">
          <Retry onClick={retry} />
        </Overlay>
      )}
      {ready && guide && <Overlay guide chip title="Đưa tay vào khung" body="Cách camera 50–70 cm, thấy rõ cẳng tay, nền đơn giản" />}
      {ready && children}
    </section>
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

function Retry({ onClick }: { onClick: () => void }) {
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
