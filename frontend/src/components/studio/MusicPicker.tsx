import { useCallback, useEffect, useRef, useState } from "react";

interface Props {
  file: File | null;
  /** Object URL for the chosen file — used for the audible preview. */
  objectUrl: string | null;
  durationSeconds: number | null;
  /** Where in the track the invitation starts, in seconds. */
  startSeconds: number;
  /** How long the invitation runs; the selection window is exactly this wide. */
  videoDurationSeconds: number;
  error: string;
  onPick: (file: File) => void;
  onStartChange: (seconds: number) => void;
  onClear: () => void;
}

/**
 * Choosing the music, the way an editor does it: the track is drawn as a
 * waveform, the part that will actually be used is a window you drag along it,
 * and a play button lets you hear exactly that part.
 *
 * The control this replaces was a bare range input spanning the whole track,
 * with a coloured "you cannot start after here" zone and a red tick. It asked
 * the customer to hold three abstractions at once — the track's length, the
 * invitation's length, and the arithmetic between them — to answer a question
 * they can only really answer by ear. Here the window's *width* is the
 * invitation's length, so the limit is not a rule to be told about: the window
 * simply cannot be dragged off the end.
 */
export default function MusicPicker(p: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [peaks, setPeaks] = useState<number[] | null>(null);
  const [analysing, setAnalysing] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [playhead, setPlayhead] = useState(0); // 0..1 within the window
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ pointerId: number; grabOffset: number } | null>(null);

  const dur = p.durationSeconds ?? 0;
  const windowSeconds = Math.min(p.videoDurationSeconds, dur || p.videoDurationSeconds);
  const maxStart = Math.max(0, dur - windowSeconds);
  const canSlide = maxStart > 0.05;
  // Three cases, and they read differently: a song longer than the invitation
  // (pick a part), one that matches it, and one that falls short.
  const shortfall = Math.max(0, p.videoDurationSeconds - dur);

  // ── waveform ────────────────────────────────────────────────────────────
  // Decoded once per file. A few hundred peaks is plenty at this width, and
  // decoding happens off the main thread inside the browser's audio engine.
  useEffect(() => {
    if (!p.file) {
      setPeaks(null);
      return;
    }
    let cancelled = false;
    setAnalysing(true);
    setPeaks(null);
    (async () => {
      try {
        const buf = await p.file!.arrayBuffer();
        const Ctx: typeof AudioContext =
          window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new Ctx();
        const decoded = await ctx.decodeAudioData(buf);
        ctx.close();
        if (cancelled) return;
        const data = decoded.getChannelData(0);
        const BUCKETS = 320;
        const per = Math.floor(data.length / BUCKETS) || 1;
        const out: number[] = [];
        for (let i = 0; i < BUCKETS; i++) {
          let peak = 0;
          const from = i * per;
          for (let j = from; j < from + per && j < data.length; j += 4) {
            const v = Math.abs(data[j]);
            if (v > peak) peak = v;
          }
          out.push(peak);
        }
        const loudest = Math.max(...out, 0.01);
        setPeaks(out.map((v) => v / loudest));
      } catch {
        // A format the browser can decode for playback but not for analysis
        // still works — the picker just falls back to a plain bar.
        if (!cancelled) setPeaks(null);
      } finally {
        if (!cancelled) setAnalysing(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [p.file]);

  // ── audible preview of the selected window ──────────────────────────────
  const stopPreview = useCallback(() => {
    const a = audioRef.current;
    if (a) {
      a.pause();
    }
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    setPreviewing(false);
    setPlayhead(0);
  }, []);

  useEffect(() => stopPreview, [stopPreview]);
  // Moving the window while it is playing would play the old part.
  useEffect(() => {
    stopPreview();
  }, [p.startSeconds, stopPreview]);

  const togglePreview = () => {
    if (previewing) {
      stopPreview();
      return;
    }
    if (!p.objectUrl) return;
    let a = audioRef.current;
    if (!a) {
      a = new Audio(p.objectUrl);
      audioRef.current = a;
    } else if (a.src !== p.objectUrl) {
      a.src = p.objectUrl;
    }
    a.currentTime = p.startSeconds;
    void a.play();
    setPreviewing(true);
    const tick = () => {
      const el = audioRef.current;
      if (!el) return;
      const elapsed = el.currentTime - p.startSeconds;
      if (elapsed >= windowSeconds) {
        stopPreview();
        return;
      }
      setPlayhead(Math.max(0, Math.min(1, elapsed / windowSeconds)));
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  useEffect(() => {
    if (audioRef.current && p.objectUrl === null) {
      audioRef.current.pause();
      audioRef.current = null;
    }
  }, [p.objectUrl]);

  // ── dragging the window ─────────────────────────────────────────────────
  const startFromClientX = (clientX: number, grabOffset: number) => {
    const el = trackRef.current;
    if (!el || !canSlide) return;
    const r = el.getBoundingClientRect();
    const winFrac = windowSeconds / dur;
    const leftFrac = (clientX - r.left) / r.width - grabOffset;
    const clamped = Math.max(0, Math.min(1 - winFrac, leftFrac));
    p.onStartChange(clamped * dur);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (!canSlide) return;
    const el = trackRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const winFrac = windowSeconds / dur;
    const startFrac = p.startSeconds / dur;
    const pointerFrac = (e.clientX - r.left) / r.width;
    // Grabbing inside the window keeps its offset under the finger; a press
    // anywhere else jumps the window's centre there, which is what people
    // expect of a scrub-like strip.
    const inside = pointerFrac >= startFrac && pointerFrac <= startFrac + winFrac;
    const grabOffset = inside ? pointerFrac - startFrac : winFrac / 2;
    dragRef.current = { pointerId: e.pointerId, grabOffset };
    e.currentTarget.setPointerCapture(e.pointerId);
    startFromClientX(e.clientX, grabOffset);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    startFromClientX(e.clientX, d.grabOffset);
  };

  const endDrag = (e: React.PointerEvent) => {
    const d = dragRef.current;
    dragRef.current = null;
    if (d && e.currentTarget.hasPointerCapture?.(d.pointerId)) {
      e.currentTarget.releasePointerCapture(d.pointerId);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!canSlide) return;
    const step = e.shiftKey ? 10 : 1;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      p.onStartChange(Math.max(0, p.startSeconds - step));
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      p.onStartChange(Math.min(maxStart, p.startSeconds + step));
    } else if (e.key === "Home") {
      e.preventDefault();
      p.onStartChange(0);
    } else if (e.key === "End") {
      e.preventDefault();
      p.onStartChange(maxStart);
    }
  };

  const handleFiles = (files: FileList | null) => {
    const f = files?.[0];
    if (f) p.onPick(f);
  };

  // ── empty state ─────────────────────────────────────────────────────────
  // A slim row, not a drop box. The full-width dashed panel this used to be
  // cost ~150px above the fold and pushed the order button off a laptop
  // screen — for a control most customers never touch. It still takes a drop.
  if (!p.file) {
    return (
      <div className="studio-scroll-safe flex flex-col items-center">
        <input
          ref={fileRef}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            handleFiles(e.dataTransfer.files);
          }}
          title="Replaces the invitation's music"
          className={`btn-brand-outline inline-flex min-h-11 items-center gap-2 ${
            dragOver ? "border-aurora-400 bg-aurora-50" : ""
          }`}
        >
          <MusicIcon />
          Use your own song
        </button>
        {p.error && <p className="mt-2 text-center text-[12px] text-rose-500">{p.error}</p>}
      </div>
    );
  }

  // ── chosen state ────────────────────────────────────────────────────────
  const winFrac = dur > 0 ? windowSeconds / dur : 1;
  const startFrac = dur > 0 ? p.startSeconds / dur : 0;

  return (
    <div className="studio-scroll-safe mx-auto w-full max-w-xl rounded-2xl border border-lumen-line bg-lumen-surface/85 p-4 backdrop-blur">
      <input
        ref={fileRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = "";
        }}
      />

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={togglePreview}
          aria-label={previewing ? "Stop preview" : "Hear this part"}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-lumen-ink text-white transition-colors hover:bg-[#402824]"
        >
          {previewing ? (
            <span className="flex gap-[3px]">
              <span className="block h-3 w-[3px] bg-current" />
              <span className="block h-3 w-[3px] bg-current" />
            </span>
          ) : (
            <span className="ml-0.5 block h-0 w-0 border-y-[6px] border-l-[10px] border-y-transparent border-l-current" />
          )}
        </button>

        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-medium text-lumen-ink">{p.file.name}</p>
          <p className="text-[12px] text-lumen-muted">
            {canSlide
              ? `Using ${fmt(p.startSeconds)}–${fmt(p.startSeconds + windowSeconds)} of ${fmt(dur)}`
              : `The whole song — ${fmt(dur)}`}
          </p>
        </div>

        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="shrink-0 text-[12.5px] font-medium text-lumen-muted transition-colors hover:text-lumen-ink"
        >
          Replace
        </button>
        <button
          type="button"
          onClick={() => {
            stopPreview();
            p.onClear();
          }}
          className="shrink-0 text-[12.5px] font-medium text-rose-500 transition-colors hover:text-rose-600"
        >
          Remove
        </button>
      </div>

      {/* The track, with the used part lit. Dragging it is the whole control:
          the window is exactly as wide as the invitation, so it cannot be put
          anywhere the song would run out. */}
      <div
        ref={trackRef}
        role={canSlide ? "slider" : undefined}
        tabIndex={canSlide ? 0 : undefined}
        aria-label={canSlide ? "Which part of the song to use" : undefined}
        aria-valuemin={canSlide ? 0 : undefined}
        aria-valuemax={canSlide ? Math.round(maxStart) : undefined}
        aria-valuenow={canSlide ? Math.round(p.startSeconds) : undefined}
        aria-valuetext={canSlide ? `Starts at ${fmt(p.startSeconds)}` : undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={onKeyDown}
        style={{ touchAction: "none" }}
        className={`relative mt-3 h-16 select-none overflow-hidden rounded-xl bg-lumen-veil outline-none ring-offset-2 focus-visible:ring-2 focus-visible:ring-aurora-400 ${
          canSlide ? "cursor-grab active:cursor-grabbing" : ""
        }`}
      >
        <Waveform peaks={peaks} analysing={analysing} />

        {/* Everything outside the window is dimmed rather than hidden, so the
            song stays legible as one thing you are choosing a part of. */}
        <div
          className="pointer-events-none absolute inset-y-0 left-0 bg-lumen-page/70"
          style={{ width: `${startFrac * 100}%` }}
        />
        <div
          className="pointer-events-none absolute inset-y-0 right-0 bg-lumen-page/70"
          style={{ width: `${Math.max(0, 1 - startFrac - winFrac) * 100}%` }}
        />
        <div
          className="pointer-events-none absolute inset-y-0 rounded-lg border-2 border-aurora-500 shadow-[0_0_0_3px_rgba(201,58,94,0.14)]"
          style={{ left: `${startFrac * 100}%`, width: `${winFrac * 100}%` }}
        />
        {previewing && (
          <div
            className="pointer-events-none absolute inset-y-0 w-[2px] bg-aurora-600"
            style={{ left: `${(startFrac + winFrac * playhead) * 100}%` }}
          />
        )}
      </div>

      <p className="mt-2 text-center text-[12px] text-lumen-muted">
        {canSlide
          ? "Drag the highlighted part to pick where the song starts"
          : shortfall > 1
            ? `The whole song is used, and the last ${fmt(shortfall)} of the invitation is silent`
            : "This song is the same length as the invitation, so all of it is used"}
      </p>

      {p.error && <p className="mt-2 text-center text-[12px] text-rose-500">{p.error}</p>}
    </div>
  );
}

/** Peaks as mirrored bars. Falls back to a flat bar when the file could not be
 *  decoded for analysis — playback and rendering are unaffected either way. */
function Waveform({ peaks, analysing }: { peaks: number[] | null; analysing: boolean }) {
  if (analysing) {
    return (
      <div className="absolute inset-0 flex items-center justify-center">
        <span className="text-[12px] text-lumen-muted">Reading the song…</span>
      </div>
    );
  }
  if (!peaks) {
    return <div className="absolute inset-y-1/2 left-0 h-[3px] w-full -translate-y-1/2 bg-lumen-line" />;
  }
  return (
    <svg
      className="absolute inset-0 h-full w-full"
      viewBox={`0 0 ${peaks.length} 100`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {peaks.map((v, i) => {
        const h = Math.max(2, v * 88);
        return <rect key={i} x={i + 0.15} y={50 - h / 2} width={0.7} height={h} fill="#C9A9A0" rx={0.35} />;
      })}
    </svg>
  );
}

function fmt(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function MusicIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M9 18V5l10-2v13" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="16" cy="16" r="3" />
    </svg>
  );
}
