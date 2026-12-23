"use client";

import { useEffect, useRef, useState } from "react";
import CameraStage from "./CameraStage";
import alphabet from "@/data/alphabet.json";
import { record, startRecording, usable, type Frame, type Recording, type Session, type SessionFile } from "@/lib/dataset";
import { downloadFile } from "@/lib/download";
import { addTake, allTakes, clearTakes, deleteTake } from "@/lib/takes";

const SESSION_KEY = "hand-sign-session";
const TARGET = 15; // takes per sign per session
const OTHER = "other";
const SIGNS = [
  ...alphabet.signs,
  { id: OTHER, shape: "Không phải chữ nào: để tay tự do, đổi tư thế liên tục, hoặc chuyển từ chữ này sang chữ khác." },
];
const LIGHTING = ["đủ sáng", "thiếu sáng", "ngược sáng"];
const DISTANCE = ["50 cm", "60 cm", "70 cm"];

const primary = "inline-flex min-h-11 items-center justify-center rounded-lg bg-amber px-4 text-sm font-medium text-panel aria-disabled:cursor-not-allowed aria-disabled:opacity-40";
const secondary = "inline-flex min-h-11 items-center justify-center rounded-lg px-4 text-sm font-medium text-fg ring-1 ring-inset ring-white/15 aria-disabled:cursor-not-allowed aria-disabled:opacity-40";
const field = "min-h-11 w-full rounded-lg bg-raised px-3 text-sm ring-1 ring-inset ring-white/15";

const label = (id: string) => (id === OTHER ? "khác" : id);

export default function Collector() {
  const [session, setSession] = useState<Session | null | "loading">("loading");
  const [takes, setTakes] = useState<{ id: number; sign: string }[]>([]);
  const [exported, setExported] = useState(true); // nothing recorded since the last export
  const [sign, setSign] = useState(SIGNS[0].id);
  const [phase, setPhase] = useState<number | "rec" | null>(null); // number = countdown seconds
  const [running, setRunning] = useState(false);
  const [seen, setSeen] = useState(false);
  const [message, setMessage] = useState("");
  const rec = useRef<Recording | null>(null);

  // pick up a session that was interrupted by a reload
  useEffect(() => {
    allTakes().then(
      (saved) => {
        const meta = localStorage.getItem(SESSION_KEY);
        setSession(meta ? JSON.parse(meta) : null);
        setTakes(saved.map((t) => ({ id: t.id!, sign: t.sign })));
        setExported(!saved.length);
      },
      () => {
        setSession(null);
        setMessage("Trình duyệt không cho lưu dữ liệu (chế độ ẩn danh?). Không ghi được ở đây.");
      },
    );
  }, []);

  const start = (form: FormData) => {
    const date = new Date().toISOString();
    const participant = String(form.get("participant")).trim() || `p-${Math.random().toString(36).slice(2, 8)}`;
    const next: Session = {
      id: `${participant}-${date.slice(0, 16).replace(/[-:]/g, "")}`,
      participant,
      date,
      lighting: String(form.get("lighting")),
      distance: String(form.get("distance")),
    };
    localStorage.setItem(SESSION_KEY, JSON.stringify(next));
    navigator.storage?.persist?.(); // best effort: asks the browser not to evict the takes
    setSession(next);
  };

  const save = async ({ take }: Recording) => {
    if (!usable(take)) {
      setMessage(`Bỏ lượt này: mất tay ${take.dropped}/${take.total} khung hình. Giữ cả bàn tay trong khung rồi ghi lại.`);
      return;
    }
    try {
      const id = await addTake(take);
      setTakes((t) => [...t, { id, sign: take.sign }]);
      setExported(false);
      setMessage(`Đã lưu 1 lượt "${label(take.sign)}" (${take.frames.length} khung hình).`);
    } catch {
      setMessage("Không lưu được lượt này. Có thể đã hết dung lượng: hãy xuất file trước.");
    }
  };

  const onFrame = (f: Frame) => {
    if (!!f.hand !== seen) setSeen(!!f.hand);
    const r = rec.current;
    if (!r) return;
    const now = record(r, f);
    if (now === "done") {
      rec.current = null;
      setPhase(null);
      void save(r);
    } else if (now !== phase) {
      setPhase(now);
    }
  };

  const onReady = (delegate: string | null) => {
    setRunning(delegate !== null);
    rec.current = null; // a camera restart voids the take in progress
    setPhase(null);
  };

  const undo = async () => {
    const last = takes[takes.length - 1];
    try {
      await deleteTake(last.id);
      setTakes((t) => t.filter((x) => x.id !== last.id));
      setMessage(`Đã xóa lượt "${label(last.sign)}" vừa ghi.`);
    } catch {
      setMessage("Không xóa được lượt vừa ghi.");
    }
  };

  const download = async (s: Session) => {
    try {
      const data: SessionFile = { version: 1, session: s, takes: await allTakes() };
      downloadFile(`${s.id}.json`, "application/json", JSON.stringify(data));
      setExported(true);
      setMessage("Đã xuất file. Kiểm tra file đã nằm trong thư mục tải về rồi mới kết thúc buổi.");
    } catch {
      setMessage("Không xuất được file. Dữ liệu vẫn còn trong trình duyệt.");
    }
  };

  const finish = async () => {
    const warning = exported ? "Xóa dữ liệu buổi này khỏi trình duyệt? File đã xuất vẫn còn." : "Buổi này CHƯA xuất file. Xóa luôn và mất hết các lượt đã ghi?";
    if (!confirm(warning)) return;
    try {
      await clearTakes();
      localStorage.removeItem(SESSION_KEY);
      setTakes([]);
      setExported(true);
      setSession(null);
      setMessage("");
    } catch {
      setMessage("Không xóa được dữ liệu.");
    }
  };

  if (session === "loading") return null;

  if (!session) {
    return (
      <main className="mx-auto w-full max-w-lg px-4 py-8">
        <h1 className="text-xl font-medium">Ghi dữ liệu ký hiệu chữ cái</h1>
        <p className="mt-2 text-sm text-fg-2">
          Mỗi buổi ghi {TARGET} lượt cho mỗi chữ, mỗi lượt 3 giây. Mỗi buổi nên khác ngày, ánh sáng hoặc khoảng cách.
        </p>
        <form
          className="mt-6 flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            start(new FormData(e.currentTarget));
          }}
        >
          <label className="flex flex-col gap-1 text-sm">
            Mã người ghi (không dùng tên thật; dùng lại cùng mã cho mọi buổi)
            <input name="participant" maxLength={32} pattern="[A-Za-z0-9_\-]*" placeholder="để trống để tự tạo" autoComplete="off" className={field} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Ánh sáng
            <select name="lighting" className={field}>{LIGHTING.map((o) => <option key={o}>{o}</option>)}</select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Khoảng cách tới camera
            <select name="distance" className={field}>{DISTANCE.map((o) => <option key={o}>{o}</option>)}</select>
          </label>
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" required className="mt-1 size-4 flex-none accent-amber" />
            <span>
              Tôi đồng ý ghi lại tọa độ 21 điểm trên bàn tay để huấn luyện mô hình nhận dạng. Không lưu video hay hình ảnh. Dữ liệu chỉ nằm
              trong trình duyệt này cho tới khi tôi tự xuất file và gửi đi, và tôi có thể yêu cầu xóa bằng mã người ghi.
            </span>
          </label>
          <button type="submit" className={primary}>Bật camera và bắt đầu</button>
        </form>
        {message && <p role="alert" className="mt-4 text-sm text-danger">{message}</p>}
      </main>
    );
  }

  const count = (id: string) => takes.filter((t) => t.sign === id).length;
  const current = SIGNS.find((s) => s.id === sign)!;
  const busy = phase !== null;
  const begin = () => {
    if (busy || rec.current || !running) return;
    setMessage("");
    rec.current = startRecording(sign);
  };
  const act = (fn: () => void, off: boolean) => ({ "aria-disabled": off, onClick: off ? undefined : fn });

  return (
    <main className="flex h-dvh w-full flex-col overflow-hidden bg-panel md:flex-row">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col py-4">
        <CameraStage onFrame={onFrame} onReady={onReady} guide={!seen && !busy}>
          {busy && (
            <div role="status" className="absolute inset-x-0 top-4 flex justify-center">
              <span className={`rounded-xl px-4 py-2 text-2xl font-medium ${phase === "rec" ? "bg-amber text-panel" : "bg-black/70"}`}>
                {phase === "rec" ? "Đang ghi, giữ tay" : phase}
              </span>
            </div>
          )}
        </CameraStage>
      </div>

      <section aria-label="Bảng ghi" className="flex h-[55dvh] w-full flex-none flex-col gap-3 overflow-y-auto bg-surface p-4 md:h-auto md:w-[400px]">
        <h1 className="text-base font-medium">Ghi dữ liệu</h1>
        <p className="font-mono text-xs text-fg-3">
          {session.id} · {session.lighting} · {session.distance} · {takes.length} lượt
        </p>

        <div role="group" aria-label="Chọn chữ" className="grid grid-cols-6 gap-1">
          {SIGNS.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={s.id === sign}
              aria-label={`${label(s.id)}, ${count(s.id)} trên ${TARGET} lượt`}
              {...act(() => setSign(s.id), busy)}
              className={`flex h-12 flex-col items-center justify-center rounded-lg text-sm ${s.id === sign ? "bg-amber text-panel" : "bg-raised"}`}
            >
              {label(s.id)}
              <span className={`font-mono text-[11px] ${s.id === sign ? "" : count(s.id) >= TARGET ? "text-amber" : "text-fg-3"}`}>
                {count(s.id)}/{TARGET}
              </span>
            </button>
          ))}
        </div>

        <p className="text-sm text-fg-2">
          <strong className="text-fg">{label(sign)}:</strong> {current.shape}{" "}
          {sign !== OTHER && <a href={alphabet.source.url} target="_blank" rel="noreferrer" className="underline">Xem hình gốc (trang {alphabet.source.page} của phụ lục)</a>}
        </p>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={primary}
            aria-disabled={busy || !running}
            onClick={begin}
          >
            Ghi 3 giây
          </button>
          <button type="button" className={secondary} {...act(undo, busy || !takes.length)}>Xóa lượt vừa ghi</button>
        </div>
        <p role="status" className="min-h-10 text-sm text-fg-2">{message}</p>

        <div className="mt-auto flex flex-wrap gap-2">
          <button type="button" className={secondary} {...act(() => void download(session), busy || !takes.length)}>Xuất file JSON</button>
          <button type="button" className={secondary} {...act(() => void finish(), busy)}>Kết thúc buổi</button>
        </div>
      </section>
    </main>
  );
}
