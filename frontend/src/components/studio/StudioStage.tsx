import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Player, type PlayerRef } from "@remotion/player";
import GenericTemplate from "@/remotion/compositions/GenericTemplate";
import { useEditorStore } from "@/store/editorStore";
import { useFilmPreview } from "./useFilmPreview";
import { blockRect, blockTags, orderedBlocks, resolveBlockText, settledBlocksAtTime } from "./blockGeometry";
import ModeToggle from "./ModeToggle";
import OnFrameEditor, { type FrameTypography } from "./OnFrameEditor";
import PreviewWatermark from "./PreviewWatermark";
import type { WordCandidates } from "@/components/common/TranslitWord";
import type { TextBlock } from "@/types";
import { track } from "@/lib/funnel";

interface Props {
  selectedBlockId: string | null;
  onSelectBlock: (blockId: string | null) => void;
  /** False on the shared `?preview=1` link: the family member being asked to
   *  approve gets the film and the transport, but no hit targets and no
   *  editor — nothing inviting a click that would do nothing. */
  interactive?: boolean;
  isRegionalFont?: boolean;
  candidates?: Record<string, WordCandidates[]>;
  candidateIndices?: Record<string, number[]>;
  onCandidateSelect?: (tag: string, wordIdx: number, candidateIdx: number) => void;
  /** Per-word alternatives for a whole-line override, keyed by block — what
   *  the spelling strip offers once the customer owns the entire line. */
  blockCandidates?: Record<string, WordCandidates[]>;
  blockCandidateIndices?: Record<string, number[]>;
  onBlockCandidateSelect?: (blockId: string, wordIdx: number, candidateIdx: number) => void;
  /** Fires once the playhead reaches the end of the film — the studio uses it
   *  to unlock "you have seen the whole thing, now render it". */
  onWatchedToEnd?: () => void;
  /** Rendered on the frame, so the choice sits with the thing it changes. */
  onModeChange?: (mode: "express" | "advanced") => void;
  tagCount?: number;
}

/**
 * The film, and the words on it.
 *
 * There is no form beside this. Every text block on screen carries a hit
 * target placed from its own normalised coordinates (blockGeometry mirrors
 * AnimatedTextBlock's placement maths), and clicking one opens a field lying
 * exactly over those words, set in that block's own font — so the customer
 * only ever edits what they can currently see, in the shape it is delivered.
 *
 * The Player keeps rendering the real composition underneath the field, which
 * is what makes the preview trustworthy: the frame behind the caret is the
 * frame the renderer will produce.
 */
export default function StudioStage({
  selectedBlockId,
  onSelectBlock,
  interactive = true,
  isRegionalFont = false,
  candidates = {},
  candidateIndices = {},
  onCandidateSelect = () => {},
  blockCandidates = {},
  blockCandidateIndices = {},
  onBlockCandidateSelect,
  onWatchedToEnd,
  onModeChange,
  tagCount = 0,
}: Props) {
  const {
    template,
    fieldValues,
    setFieldValue,
    blockOverrides,
    setBlockOverride,
    editorMode,
    initAdvancedMode,
    seekToTime,
  } = useEditorStore();
  const { inputProps, effectiveValues, fontFamilies, previewReady } = useFilmPreview();

  const playerRef = useRef<PlayerRef>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  // A single, brief outline of the editable lines when the film first settles.
  // The boxes are invisible at rest by design (see the hit targets below), so
  // without one showing there is nothing on a touch screen — where there is no
  // hover — to say the words can be typed on.
  const [hinting, setHinting] = useState(true);
  const [frameWidth, setFrameWidth] = useState(0);

  const fps = template?.fps ?? 30;
  const durationInFrames = template?.duration_frames ?? 1;
  const time = frame / fps;

  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setFrameWidth(entry.contentRect.width));
    ro.observe(el);
    setFrameWidth(el.getBoundingClientRect().width);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const p = playerRef.current;
    if (!p) return;
    const onFrame = (e: { detail: { frame: number } }) => setFrame(e.detail.frame);
    const onPlay = () => {
      setPlaying(true);
      if (interactive) track("preview_play", { templateId: template?.id });
    };
    const onPause = () => setPlaying(false);
    p.addEventListener("frameupdate", onFrame);
    // `frameupdate` only fires while frames advance, so a programmatic seek on
    // a paused player is silent. Without `seeked` the playhead state stayed at
    // 0 after every jump, and the hit targets — derived from it — never showed.
    p.addEventListener("seeked", onFrame);
    p.addEventListener("play", onPlay);
    p.addEventListener("pause", onPause);
    return () => {
      p.removeEventListener("frameupdate", onFrame);
      p.removeEventListener("seeked", onFrame);
      p.removeEventListener("play", onPlay);
      p.removeEventListener("pause", onPause);
    };
  }, [template?.id]);

  // The player loops, so it never fires `ended`; reaching the last frames is
  // what counts as having watched the film through.
  useEffect(() => {
    if (durationInFrames > 1 && frame >= durationInFrames - 3) {
      onWatchedToEnd?.();
      if (interactive) track("preview_complete", { templateId: template?.id });
    }
  }, [frame, durationInFrames, onWatchedToEnd, interactive, template?.id]);

  /* Time actually spent watching, accumulated in wall-clock seconds while the
     player is running. Counted this way rather than from the playhead because
     scrubbing to 0:10 is not the same as watching ten seconds of it — the
     question the dashboard asks is whether a design held attention. */
  const watchedMs = useRef(0);
  useEffect(() => {
    if (!playing || !interactive) return;
    const started = Date.now();
    // Checked while it runs, so ten seconds of uninterrupted watching counts
    // without waiting for a pause; the total is banked on the way out so
    // several short viewings add up to the same milestone.
    const id = setInterval(() => {
      if (watchedMs.current + (Date.now() - started) >= 10_000) {
        track("preview_10s", { templateId: template?.id, value: 10 });
      }
    }, 500);
    return () => {
      clearInterval(id);
      watchedMs.current += Date.now() - started;
    };
  }, [playing, interactive, template?.id]);

  // Hold playback while a regional-script conversion is in flight. Never
  // auto-resumes: playback only ever starts from a real user press.
  useEffect(() => {
    if (!previewReady) playerRef.current?.pause();
  }, [previewReady]);

  const seekSeconds = useCallback(
    (seconds: number) => {
      const p = playerRef.current;
      if (!p) return false;
      const target = Math.max(0, Math.min(durationInFrames - 1, Math.round(seconds * fps)));
      // Only pause if it is actually running: a drag calls this every frame,
      // and pausing an already-paused player each time is pure work.
      if (p.isPlaying()) p.pause();
      p.seekTo(target);
      // Mirrored locally as well as through `seeked`, so the overlay tracks the
      // playhead on the same tick as the gesture.
      setFrame(target);
      return true;
    },
    [durationInFrames, fps],
  );

  useEffect(() => {
    if (seekToTime === null || !template) return;
    seekSeconds(seekToTime.time);
    setTimeout(() => useEditorStore.getState().clearSeek(), 0);
  }, [seekToTime, template, seekSeconds]);

  const blocks = useMemo(() => template?.text_blocks ?? [], [template]);
  const lines = useMemo(() => orderedBlocks(blocks), [blocks]);
  // Only settled lines get a hit target — while a line is animating in or out
  // its words are not where blockRect says they are. See settledBlocksAtTime.
  const visible = useMemo(() => settledBlocksAtTime(blocks, time), [blocks, time]);
  const selected = useMemo(
    () => blocks.find((b) => b.id === selectedBlockId) ?? null,
    [blocks, selectedBlockId],
  );

  const selectBlock = useCallback(
    (block: TextBlock, opts?: { keepTime?: boolean }) => {
      // Tapping a line that is playing should stop on the words the customer
      // just aimed at. Jumping to the block's midpoint instead would move the
      // frame out from under the tap. Picks from the transport and from
      // Prev/Next still centre the line, because there the point *is* to go to
      // it.
      if (!opts?.keepTime) {
        const start = block.start_time ?? 0;
        const end = block.end_time ?? start;
        seekSeconds((start + end) / 2);
      } else {
        playerRef.current?.pause();
      }
      onSelectBlock(block.id);
    },
    [onSelectBlock, seekSeconds],
  );

  // Tab and the Prev/Next buttons walk the film's lines in playing order.
  const stepBlock = useCallback(
    (delta: number) => {
      // Tab walks what the customer may actually edit, so in express mode it
      // skips the designer's own lines rather than stopping on a dead one.
      const walkable =
        editorMode === "advanced" ? lines : lines.filter((b) => blockTags(b).length > 0);
      if (walkable.length === 0) return;
      const at = walkable.findIndex((b) => b.id === selectedBlockId);
      const from = at < 0 ? 0 : at;
      const next = walkable[(((from + delta) % walkable.length) + walkable.length) % walkable.length];
      selectBlock(next);
    },
    [lines, selectedBlockId, selectBlock, editorMode],
  );

  /* No parking seek. The studio used to jump to the first line on arrival so
     the canvas had something to tap immediately, but landing mid-video reads as
     a half-loaded player — you are shown an invitation that has apparently
     already started. Both the studio and a shared preview now open on frame 0,
     and discovery is handled by the hint below, which waits for the first line
     to actually appear instead of seeking to it. */


  useEffect(() => {
    if (!selected) return;
    const start = selected.start_time ?? 0;
    const end = selected.end_time ?? start;
    if (time < start || time > end) seekSeconds((start + end) / 2);
    // Only when the selection changes — following `time` would fight scrubbing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id]);

  /** The typography the composition is actually rendering a block with: the
   *  admin's per-block font (else the template default), the admin's colour
   *  unless a customer override exists, and size as a ratio of frame height.
   *  Read off the same values fed to the Player, so the field on the frame
   *  cannot drift from the text under it. */
  const typographyFor = useCallback(
    (block: TextBlock): FrameTypography => {
      const familyId = block.font_id ?? template?.default_font_id ?? null;
      const overrideFamily = inputProps.overrideFontFamily;
      const height = template?.height ?? 1920;
      return {
        // Same fallback chain as AnimatedTextBlock, down to the last resort:
        // a block with no font set renders in sans-serif there, so the field
        // has to say sans-serif too or the two disagree on screen.
        fontFamily:
          overrideFamily || (familyId ? (fontFamilies[familyId] ?? "sans-serif") : "sans-serif"),
        fontSizePx: block.font_size_ratio * height,
        color:
          inputProps.textColorOverrides?.[block.id] ||
          inputProps.textColorOverrides?._default ||
          block.text_color ||
          template?.default_text_color ||
          "#FFFFFF",
        textAlign: (block.text_align as "left" | "center" | "right") ?? "center",
        letterSpacingPx: (block.letter_spacing ?? 0) * block.font_size_ratio * height,
        fontWeight: block.font_weight ?? undefined,
      };
    },
    [template, fontFamilies, inputProps.overrideFontFamily, inputProps.textColorOverrides],
  );

  /* Outline the editable lines briefly, the first time any of them is on
     screen. Timing it from load was fine while the studio parked on a line;
     with the film starting at frame 0 — usually an empty plate — the window
     expired before there was anything to outline. */
  const hintArmed = useRef(false);
  useEffect(() => {
    if (!previewReady || !interactive || playing) return;
    if (hintArmed.current || visible.length === 0) return;
    hintArmed.current = true;
    const t = setTimeout(() => setHinting(false), 2600);
    return () => clearTimeout(t);
  }, [previewReady, interactive, playing, visible.length]);

  /* Switching modes changes which lines the customer may touch, so the outline
     comes back for a moment to show what just became editable — the one thing a
     toggle cannot say in words. */
  const firstMode = useRef(true);
  useEffect(() => {
    if (firstMode.current) {
      firstMode.current = false;
      return;
    }
    if (!interactive) return;
    hintArmed.current = true;
    setHinting(true);
    const t = setTimeout(() => setHinting(false), 2200);
    return () => clearTimeout(t);
  }, [editorMode, interactive]);

  /* Once a line has been opened, the hint has done its job. Without this it
     fired *after* the customer's first edit — the film is paused on a line at
     exactly that moment — putting an outline around words they had just
     finished typing into. */
  useEffect(() => {
    if (!selectedBlockId) return;
    hintArmed.current = true;
    setHinting(false);
  }, [selectedBlockId]);

  if (!template) return null;

  const scale = frameWidth > 0 ? frameWidth / template.width : 0;

  return (
    <div className="flex w-full flex-col items-center">
      <div
        ref={frameRef}
        className="studio-frame relative mx-auto w-full max-w-full select-none overflow-hidden rounded-[22px] bg-lumen-ink shadow-[0_40px_90px_-40px_rgba(108,92,231,0.85)] ring-1 ring-white/60"
        style={{
          aspectRatio: `${template.width} / ${template.height}`,
          // --stage-h is breakpoint-dependent (index.css): a phone has to leave
          // room under the film for the transport and the pinned render bar.
          maxHeight: "var(--stage-h)",
          width: `min(100%, calc(var(--stage-h) * ${template.width / template.height}))`,
        }}
      >
        <Player
          ref={playerRef as React.RefObject<PlayerRef>}
          component={GenericTemplate}
          inputProps={inputProps}
          durationInFrames={durationInFrames}
          fps={fps}
          compositionWidth={template.width}
          compositionHeight={template.height}
          style={{ width: "100%", height: "100%" }}
          loop
          numberOfSharedAudioTags={5}
          // Tapping the video plays and pauses it. The hit targets sit above
          // this and take their own clicks, so a tap on a line still edits it;
          // a tap anywhere else on the frame is a play/pause.
          clickToPlay
          // Space belongs to whatever the customer is typing into. Left on, it
          // paused the video from inside the on-frame field.
          spaceKeyToPlayOrPause={false}
        />

        {/* Anti-piracy tiling, inherited from the invitation-video preview and
            intentionally dense: cropping one region out of a screen recording
            still leaves marks in frame. */}
        <PreviewWatermark />

        {/* Hit targets, only for lines currently on screen and standing still —
            the customer can only edit what they can see. They stay live while
            the video plays, so a line can be tapped the moment it is noticed:
            the tap pauses on that frame and opens the field there.

            Still no box at rest. While playing, each line carries a soft
            underline instead — enough to say "these words are yours" without
            putting a form over the video the customer is trying to watch. */}
        {interactive && (
          // Inert as a layer: only the targets themselves take clicks, so the
          // rest of the frame reaches the Player's clickToPlay underneath.
          <div className="pointer-events-none absolute inset-0">
            {visible.map((block) => {
              if (block.id === selectedBlockId) return null;
              /* Express mode is the blanks only: a line with no tags belongs to
                 the design, so it gets no target and cannot be tapped. It comes
                 back the moment the customer switches to rewriting every word. */
              if (editorMode !== "advanced" && blockTags(block).length === 0) return null;
              const text = resolveBlockText(block, effectiveValues, blockOverrides[block.id]);
              const rect = blockRect(block, text);
              return (
                <button
                  key={block.id}
                  type="button"
                  onClick={() => selectBlock(block, { keepTime: playing })}
                  aria-label={`Edit "${text.slice(0, 40)}"`}
                  /* Nothing is drawn at rest. A permanent outline around every
                     line turns the film — the thing being sold — into a form,
                     and it is still there while the customer is only looking.
                     The target keeps its full area; it just says nothing until
                     the pointer is on it, or until the opening hint. */
                  /* The outline is drawn in the accent with a white halo, not
                     in plain white: template artwork runs from near-black to
                     near-white, and only a two-tone edge survives both. */
                  /* studio-hit carries the hover outline, and it is defined
                     under @media (hover: hover) in index.css. A tap on a phone
                     otherwise leaves the emulated pointer on the line, so the
                     box stayed drawn after Done — exactly what it must not do. */
                  /* The hint only ever shows on a still frame. It used to be
                     timed from load, when the studio parked on a line and was
                     paused; now that the film opens at frame 0 the first line
                     appears *during playback*, and drawing the outline there
                     put boxes back on the video mid-play — the thing the
                     resting state exists to avoid. */
                  className={`studio-hit group pointer-events-auto absolute cursor-text rounded-lg transition-all duration-300 ${
                    hinting && !playing
                      ? "ring-2 ring-aurora-500/70 shadow-[0_0_0_4px_rgba(255,255,255,0.35)]"
                      : "ring-0 shadow-none"
                  }`}
                  style={{
                    left: `${rect.left * 100}%`,
                    top: `${rect.top * 100}%`,
                    width: `${rect.width * 100}%`,
                    height: `${rect.height * 100}%`,
                  }}
                >
                  {!playing && (
                    <span className="pointer-events-none absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-lumen-ink/90 px-2.5 py-1 text-[11px] font-semibold tracking-[0.01em] text-white opacity-0 shadow-sm backdrop-blur transition-opacity duration-200 group-hover:opacity-100">
                      Tap to edit
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {interactive && selected && !playing && (
          <OnFrameEditor
            key={selected.id}
            block={selected}
            text={resolveBlockText(selected, effectiveValues, blockOverrides[selected.id])}
            /* The Latin behind the frame's script — what a whole-line field
               starts from before the customer has typed anything into it. */
            rawText={resolveBlockText(selected, fieldValues, blockOverrides[selected.id])}
            type={typographyFor(selected)}
            scale={scale}
            tagValues={effectiveValues}
            rawValues={fieldValues}
            override={blockOverrides[selected.id]}
            mode={editorMode}
            isRegionalFont={isRegionalFont}
            candidates={candidates}
            candidateIndices={candidateIndices}
            onCandidateSelect={onCandidateSelect}
            blockCandidates={blockCandidates[selected.id]}
            blockCandidateIndices={blockCandidateIndices[selected.id]}
            onBlockCandidateSelect={
              onBlockCandidateSelect
                ? (wordIdx, candidateIdx) => onBlockCandidateSelect(selected.id, wordIdx, candidateIdx)
                : undefined
            }
            onTagChange={setFieldValue}
            onOverrideChange={(value) => {
              // Overriding a whole line is the advanced path. Entering it from
              // the canvas must seed every other block first, or the render
              // arrives with one line filled and the rest blank.
              if (editorMode !== "advanced") {
                const expanded: Record<string, string> = {};
                for (const b of blocks) {
                  if (!b.content) continue;
          /* Seed with what the customer typed, not with the conversion.
             effectiveValues holds the transliterated text — the words as the
             frame shows them — so seeding from it put Gujarati in a field whose
             whole contract is that it holds the Latin you type and the frame
             behind shows the script. */
                  expanded[b.id] = resolveBlockText(b, fieldValues);
                }
                initAdvancedMode(expanded);
              }
              setBlockOverride(selected.id, value);
            }}
            onClose={() => onSelectBlock(null)}
            onStep={stepBlock}
          />
        )}

        {/* On the frame, bottom centre: on a phone the controls under the video
            are below the fold, and this one decides what tapping a line even
            does — it has to be where the tapping happens. */}
        {/* Not while a line is open: the editor's Done button is pinned to the
            same edge, and two controls stacked on one another is worse than
            either. */}
        {interactive && onModeChange && !playing && !selected && (
          <div className="pointer-events-none absolute inset-x-0 bottom-1.5 z-30 flex justify-center px-2">
            <div className="pointer-events-auto">
              <ModeToggle mode={editorMode} onChange={onModeChange} tagCount={tagCount} />
            </div>
          </div>
        )}

        {!previewReady && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-lumen-ink/45 backdrop-blur-[2px]">
            <div className="text-center">
              <div className="mx-auto mb-2 h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
              <p className="text-[12px] tracking-[0.01em] text-white/80">Setting the type</p>
            </div>
          </div>
        )}
      </div>

      <Transport
        playing={playing}
        time={time}
        duration={durationInFrames / fps}
        blocks={lines}
        selectedBlockId={selectedBlockId}
        interactive={interactive}
        onToggle={() => {
          if (playing) {
            playerRef.current?.pause();
          } else {
            // Editing and playing are separate modes: leaving a field open
            // would park a caret on a moving frame.
            onSelectBlock(null);
            playerRef.current?.play();
          }
        }}
        onSeek={seekSeconds}
        onPickBlock={selectBlock}
      />
    </div>
  );
}

/** Play/pause, a scrub bar, and a mark for every line in the film — the marks
 *  double as a table of contents: clicking one jumps there and opens it. */
function Transport({
  playing,
  time,
  duration,
  blocks,
  selectedBlockId,
  interactive,
  onToggle,
  onSeek,
  onPickBlock,
}: {
  playing: boolean;
  time: number;
  duration: number;
  blocks: TextBlock[];
  selectedBlockId: string | null;
  interactive: boolean;
  onToggle: () => void;
  onSeek: (seconds: number) => void;
  onPickBlock: (block: TextBlock) => void;
}) {
  const barRef = useRef<HTMLDivElement>(null);
  const pct = duration > 0 ? Math.min(100, (time / duration) * 100) : 0;

  /* One drag, tracked by hand.

     `fromMark` is the interesting case. A press that lands on a line mark might
     be a tap (jump to that line) or the start of a scrub, and the marks cluster
     at the head of the bar — several films open with two or three lines in the
     first seconds — so "press near the start and drag" is a completely ordinary
     gesture. Deciding at pointerdown, as this did, meant every such drag was
     swallowed and the bar simply did not move. So the press is left ambiguous
     and resolved on movement: past a few pixels it becomes a scrub, takes the
     capture, and suppresses the click the mark would otherwise fire. */
  const drag = useRef<{ id: number; startX: number; scrubbing: boolean; fromMark: boolean } | null>(null);
  const suppressMarkClick = useRef(false);

  // Pointer events arrive faster than frames — a trackpad emits well over 100 a
  // second. Seeking a Remotion Player on each one queues more work than a frame
  // can drain and the drag visibly lags the thumb, so moves are collapsed into
  // one seek per animation frame.
  const pendingX = useRef<number | null>(null);
  const rafId = useRef<number | null>(null);

  const seekToClientX = useCallback(
    (clientX: number) => {
      const el = barRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
      onSeek(ratio * duration);
    },
    [duration, onSeek],
  );

  const scrubTo = useCallback(
    (clientX: number) => {
      pendingX.current = clientX;
      if (rafId.current !== null) return;
      rafId.current = requestAnimationFrame(() => {
        rafId.current = null;
        const x = pendingX.current;
        pendingX.current = null;
        if (x !== null) seekToClientX(x);
      });
    },
    [seekToClientX],
  );

  useEffect(
    () => () => {
      if (rafId.current !== null) cancelAnimationFrame(rafId.current);
    },
    [],
  );

  const endDrag = useCallback((e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    // Flush the last position, which may still be sitting in the rAF queue.
    if (pendingX.current !== null) {
      const x = pendingX.current;
      pendingX.current = null;
      seekToClientX(x);
    }
    if (e.currentTarget.hasPointerCapture?.(d.id)) e.currentTarget.releasePointerCapture(d.id);
  }, [seekToClientX]);

  const momentMarks = useMemo(() => {
    const seen = new Set<string>();
    const out: { block: TextBlock; at: number }[] = [];
    for (const b of blocks) {
      const start = b.start_time ?? 0;
      const key = start.toFixed(2);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ block: b, at: duration > 0 ? (start / duration) * 100 : 0 });
    }
    return out;
  }, [blocks, duration]);

  return (
    <div className="mt-4 flex w-full max-w-3xl items-center gap-4 px-1">
      <button
        onClick={onToggle}
        aria-label={playing ? "Pause" : "Play"}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-lumen-ink text-lumen-page shadow-sm transition-colors hover:bg-[#3A322B]"
      >
        {playing ? (
          <span className="flex gap-1">
            <span className="block h-3.5 w-[3px] bg-current" />
            <span className="block h-3.5 w-[3px] bg-current" />
          </span>
        ) : (
          <span className="ml-0.5 block h-0 w-0 border-y-[7px] border-l-[11px] border-y-transparent border-l-current" />
        )}
      </button>

      <div className="flex-1">
        <div
          ref={barRef}
          onPointerDown={(e) => {
            const onMark = !!(e.target as HTMLElement).closest("button");
            suppressMarkClick.current = false;
            drag.current = { id: e.pointerId, startX: e.clientX, scrubbing: !onMark, fromMark: onMark };
            if (onMark) return; // might still be a tap on that mark — see `drag`
            e.currentTarget.setPointerCapture(e.pointerId);
            scrubTo(e.clientX);
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d || d.id !== e.pointerId) return;
            if (!d.scrubbing) {
              // Still ambiguous: only past the slop does this become a scrub.
              if (Math.abs(e.clientX - d.startX) < 6) return;
              d.scrubbing = true;
              suppressMarkClick.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
            }
            scrubTo(e.clientX);
          }}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          /* 44px tall so the line marks inside it are thumb-sized; the rule
             itself stays a hairline, centred. touch-action:none because
             otherwise the browser claims a horizontal drag as a page pan and
             cancels the gesture — the bar simply would not follow a thumb. */
          style={{ touchAction: "none" }}
          className="relative h-11 cursor-pointer touch-none"
        >
          <div className="absolute top-1/2 h-[3px] w-full -translate-y-1/2 rounded-full bg-lumen-line" />
          {/* Progress and handle are positioned with transforms rather than
              width/left: during playback this updates every frame, and a
              percentage width relayouts the bar and every mark inside it each
              time, which is what made the playhead stutter. A transform stays
              on the compositor. */}
          <div
            className="absolute left-0 top-1/2 h-[3px] w-full origin-left -translate-y-1/2 rounded-full bg-gradient-to-r from-aurora-400 to-aurora-500"
            style={{ transform: `translateY(-50%) scaleX(${pct / 100})` }}
          />

          {/* One mark per distinct moment. Several lines often appear together
              (a name and the line under it share a start time), and drawing a
              mark each stacked them on the same pixel — the top one swallowed
              the clicks meant for the others. Picking a moment opens the first
              line at it; the rest are reached on the frame itself. */}
          {interactive &&
            momentMarks.map(({ block: b, at }) => {
              const active = b.id === selectedBlockId;
              return (
                <button
                  key={b.id}
                  type="button"
                  title={b.content}
                  onClick={(e) => {
                    e.stopPropagation();
                    // The press that started here turned into a scrub; jumping
                    // to this line as well would undo the drag the customer
                    // just made.
                    if (suppressMarkClick.current) {
                      suppressMarkClick.current = false;
                      return;
                    }
                    onPickBlock(b);
                  }}
                  /* The dot people see is 10px; the target around it is 36
                     by 44, because on a phone a 10px dot is not tappable. */
                  className="group absolute top-1/2 flex h-11 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center"
                  style={{ left: `${at}%` }}
                >
                  <span
                    className={[
                      "block h-2.5 w-2.5 rounded-full border transition-all",
                      active
                        ? "border-aurora-600 bg-aurora-400 scale-125"
                        : "border-lumen-line bg-lumen-surface group-hover:border-aurora-400 group-hover:scale-125",
                    ].join(" ")}
                  />
                </button>
              );
            })}

          <div
            className="pointer-events-none absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-aurora-500 bg-lumen-surface shadow"
            style={{ left: `${pct}%` }}
          />
        </div>
      </div>

      <span className="shrink-0 text-[11px] tracking-[0.01em] tabular-nums text-lumen-muted">
        {formatClock(time)} / {formatClock(duration)}
      </span>
    </div>
  );
}

function formatClock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
