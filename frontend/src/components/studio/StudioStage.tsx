import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Player, type PlayerRef } from "@remotion/player";
import GenericTemplate from "@/remotion/compositions/GenericTemplate";
import { useEditorStore } from "@/store/editorStore";
import { useFilmPreview } from "./useFilmPreview";
import { blockRect, blockTags, blocksAtTime, isPureTagBlock, resolveBlockText } from "./blockGeometry";
import PreviewWatermark from "./PreviewWatermark";
import type { TextBlock } from "@/types";

interface Props {
  /** Block the customer is currently editing, or null. Owned by the page so
   *  the side rail and the canvas stay in step. */
  selectedBlockId: string | null;
  onSelectBlock: (blockId: string | null) => void;
  /** False on the shared `?preview=1` link, which is for the family member
   *  being asked to approve the film: they get the transport, but no hit
   *  targets and no editing plate — nothing that invites a click that would
   *  do nothing, and nothing that hints at someone else's draft. */
  interactive?: boolean;
}

/**
 * The film, and the words on it.
 *
 * The customer edits by clicking the text *in the frame* — there is no form.
 * Every text block gets a hit target positioned from its own normalised
 * coordinates (blockGeometry mirrors AnimatedTextBlock's placement maths), and
 * selecting one opens an editing plate pinned over that spot.
 *
 * The plate covers the live text rather than trying to replace it: the Player
 * keeps rendering the real composition underneath, so the words behind the
 * plate are always the actual render output, updating on every keystroke.
 */
export default function StudioStage({ selectedBlockId, onSelectBlock, interactive = true }: Props) {
  const { template, fieldValues, setFieldValue, blockOverrides, setBlockOverride, editorMode, initAdvancedMode, seekToTime } =
    useEditorStore();
  const { inputProps, effectiveValues, previewReady } = useFilmPreview();

  const playerRef = useRef<PlayerRef>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [frameWidth, setFrameWidth] = useState(0);

  const fps = template?.fps ?? 30;
  const durationInFrames = template?.duration_frames ?? 1;
  const time = frame / fps;

  // Track the rendered width so the editing plate can match the film's own
  // type size — everything else positions in percentages and needs no pixels.
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setFrameWidth(entry.contentRect.width));
    ro.observe(el);
    setFrameWidth(el.getBoundingClientRect().width);
    return () => ro.disconnect();
  }, []);

  // Player events -> local transport state.
  useEffect(() => {
    const p = playerRef.current;
    if (!p) return;
    const onFrame = (e: { detail: { frame: number } }) => setFrame(e.detail.frame);
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    p.addEventListener("frameupdate", onFrame);
    // `frameupdate` only fires while frames are actually advancing, so a
    // programmatic seek on a paused player is silent. Without `seeked` the
    // playhead state stayed at 0 after every jump, and the hit targets — which
    // are derived from it — never appeared.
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

  // Hold playback while a regional-script conversion is in flight. Deliberately
  // never auto-resumes: playback only ever starts from a real user press.
  useEffect(() => {
    if (!previewReady) playerRef.current?.pause();
  }, [previewReady]);

  // Store-driven seeks (the side rail asking for a block's moment).
  useEffect(() => {
    if (seekToTime === null || !template) return;
    playerRef.current?.seekTo(Math.round(seekToTime.time * fps));
    playerRef.current?.pause();
    setTimeout(() => useEditorStore.getState().clearSeek(), 0);
  }, [seekToTime, template, fps]);

  const seekSeconds = useCallback(
    (seconds: number) => {
      const p = playerRef.current;
      if (!p) return false;
      const target = Math.max(0, Math.min(durationInFrames - 1, Math.round(seconds * fps)));
      p.pause();
      p.seekTo(target);
      // Mirrored locally as well as via the `seeked` listener: the overlay
      // should track the playhead on the same tick as the scrub gesture.
      setFrame(target);
      return true;
    },
    [durationInFrames, fps],
  );

  const blocks = useMemo(() => template?.text_blocks ?? [], [template]);
  const visible = useMemo(() => blocksAtTime(blocks, time), [blocks, time]);

  // Park the playhead on the first line the moment the film loads. Frame 0 of
  // most templates is an empty establishing shot — landing there means the
  // canvas offers nothing to click, and the one thing this studio asks the
  // customer to do (type on the words) is invisible until they scrub.
  const parked = useRef<string | null>(null);
  useEffect(() => {
    if (!template || blocks.length === 0) return;
    if (parked.current === template.id) return;
    const first = [...blocks].sort((a, b) => (a.start_time ?? 0) - (b.start_time ?? 0))[0];
    const start = first.start_time ?? 0;
    const end = first.end_time ?? start;

    // The Player mounts a frame or two after this effect, so retry briefly
    // until the ref is live rather than firing once into a null. The "already
    // parked" marker is set only once a seek actually lands: setting it up
    // front meant StrictMode's double-invoke tore down the first interval and
    // then took the early return on the second pass, so in dev the film never
    // moved off frame 0 and the frame had nothing to click.
    let tries = 0;
    const id = setInterval(() => {
      if (seekSeconds((start + end) / 2)) {
        parked.current = template.id;
        clearInterval(id);
      } else if (++tries > 40) {
        clearInterval(id);
      }
    }, 50);
    return () => clearInterval(id);
  }, [template?.id, blocks, seekSeconds, template]);
  const selected = useMemo(
    () => blocks.find((b) => b.id === selectedBlockId) ?? null,
    [blocks, selectedBlockId],
  );

  // Selecting a block parks the playhead in the middle of its moment, so the
  // words being edited are the words on screen.
  const selectBlock = useCallback(
    (block: TextBlock) => {
      const start = block.start_time ?? 0;
      const end = block.end_time ?? start;
      seekSeconds((start + end) / 2);
      onSelectBlock(block.id);
    },
    [onSelectBlock, seekSeconds],
  );

  useEffect(() => {
    if (!selected) return;
    const start = selected.start_time ?? 0;
    const end = selected.end_time ?? start;
    if (time < start || time > end) seekSeconds((start + end) / 2);
    // Only when the selection itself changes — following `time` here would
    // fight the customer's own scrubbing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id]);

  if (!template) return null;

  return (
    <div className="flex w-full flex-col items-center">
      <div
        ref={frameRef}
        className="studio-frame relative mx-auto w-full max-w-full select-none bg-black"
        style={{
          aspectRatio: `${template.width} / ${template.height}`,
          // --stage-h is breakpoint-dependent (index.css): a phone has to leave
          // room under the film for the transport AND the pinned order bar,
          // and at 72svh the transport ended up hidden behind that bar.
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
        />

        {/* Anti-piracy tiling, inherited from the invitation-video preview and
            intentionally dense: cropping one region out of a screen recording
            still leaves marks in frame. */}
        <PreviewWatermark />

        {/* Hit targets. Only blocks actually on screen are clickable, so the
            customer is always editing something they can see. */}
        <div className="absolute inset-0">
          {(interactive ? visible : []).map((block) => {
            const text = resolveBlockText(block, effectiveValues, blockOverrides[block.id]);
            const rect = blockRect(block, text);
            const isSelected = block.id === selectedBlockId;
            return (
              <button
                key={block.id}
                type="button"
                onClick={() => selectBlock(block)}
                aria-label={`Edit "${text.slice(0, 40)}"`}
                className={[
                  "group absolute transition-colors duration-200",
                  isSelected
                    ? "border border-ember-400"
                    : "border border-dashed border-transparent hover:border-ember-300/70",
                ].join(" ")}
                style={{
                  left: `${rect.left * 100}%`,
                  top: `${rect.top * 100}%`,
                  width: `${rect.width * 100}%`,
                  height: `${rect.height * 100}%`,
                }}
              >
                <span className="pointer-events-none absolute -top-6 left-0 hidden whitespace-nowrap bg-ember-400 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-micro text-cinema-void group-hover:block">
                  Type here
                </span>
              </button>
            );
          })}
        </div>

        {interactive && selected && (
          <EditPlate
            key={selected.id}
            block={selected}
            frameWidth={frameWidth}
            compositionWidth={template.width}
            compositionHeight={template.height}
            text={resolveBlockText(selected, effectiveValues, blockOverrides[selected.id])}
            fieldValues={fieldValues}
            override={blockOverrides[selected.id]}
            onTagChange={setFieldValue}
            onOverrideChange={(value) => {
              // Overriding a block's whole text is the advanced path. Entering
              // it from the canvas has to seed every other block first, or the
              // render would receive one overridden line and blanks elsewhere.
              if (editorMode !== "advanced") {
                const expanded: Record<string, string> = {};
                for (const b of blocks) {
                  if (!b.content) continue;
                  expanded[b.id] = resolveBlockText(b, effectiveValues);
                }
                initAdvancedMode(expanded);
              }
              setBlockOverride(selected.id, value);
            }}
            onClose={() => onSelectBlock(null)}
          />
        )}

        {!previewReady && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/40 backdrop-blur-[2px]">
            <div className="text-center">
              <div className="mx-auto mb-2 h-5 w-5 animate-spin rounded-full border-2 border-white/25 border-t-white" />
              <p className="cine-label text-white/70">Setting the type</p>
            </div>
          </div>
        )}
      </div>

      <Transport
        playing={playing}
        time={time}
        duration={durationInFrames / fps}
        blocks={blocks}
        selectedBlockId={selectedBlockId}
        onToggle={() => (playing ? playerRef.current?.pause() : playerRef.current?.play())}
        onSeek={seekSeconds}
        onPickBlock={selectBlock}
      />
    </div>
  );
}

/**
 * The editing surface for one block, pinned over that block in the frame.
 *
 * A block that is nothing but a single tag gets true type-on-the-film editing:
 * one field, set in the block's own alignment and scaled to the block's own
 * size. Anything else — mixed static text and tags, or several tags in one
 * line — gets one labelled field per tag, because there the customer only owns
 * parts of the sentence. Blocks with no tags at all fall through to a whole-
 * text override.
 */
function EditPlate({
  block,
  frameWidth,
  compositionWidth,
  compositionHeight,
  text,
  fieldValues,
  override,
  onTagChange,
  onOverrideChange,
  onClose,
}: {
  block: TextBlock;
  frameWidth: number;
  compositionWidth: number;
  compositionHeight: number;
  text: string;
  fieldValues: Record<string, string>;
  override?: string;
  onTagChange: (tag: string, value: string) => void;
  onOverrideChange: (value: string) => void;
  onClose: () => void;
}) {
  const rect = blockRect(block, text);
  const tags = useMemo(() => Array.from(new Set(blockTags(block))), [block]);
  const inline = tags.length === 1 && isPureTagBlock(block) && override === undefined;
  const firstRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null);

  useEffect(() => {
    firstRef.current?.focus();
    firstRef.current?.select?.();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Composition pixels -> rendered pixels, so the inline field is set at the
  // same optical size as the text it sits on. font_size_ratio is a fraction of
  // the frame HEIGHT (see AnimatedTextBlock), hence the height term here.
  const scale = frameWidth > 0 ? frameWidth / compositionWidth : 0;
  const inlineFontPx = block.font_size_ratio * compositionHeight * scale;

  if (inline) {
    const tag = tags[0];
    return (
      <div
        className="absolute z-30"
        style={{
          left: `${rect.left * 100}%`,
          top: `${rect.top * 100}%`,
          width: `${rect.width * 100}%`,
        }}
      >
        <input
          ref={firstRef as React.RefObject<HTMLInputElement>}
          value={fieldValues[tag] ?? ""}
          placeholder={tag}
          onChange={(e) => onTagChange(tag, e.target.value)}
          onBlur={onClose}
          onKeyDown={(e) => {
            if (e.key === "Enter") onClose();
          }}
          className="w-full border-0 bg-black/55 px-2 py-1 text-cinema-bone caret-ember-400 outline-none ring-1 ring-ember-400 backdrop-blur-sm placeholder:text-white/35"
          style={{
            fontSize: inlineFontPx > 8 ? inlineFontPx : undefined,
            lineHeight: 1.25,
            textAlign: (block.text_align as "left" | "center" | "right") ?? "center",
            fontFamily: "inherit",
          }}
        />
      </div>
    );
  }

  // Anchored card. Flipped above the block when the block sits low in the
  // frame, so the card never runs off the bottom edge.
  const below = rect.top + rect.height < 0.6;
  return (
    <div
      className="absolute z-30 w-[min(90%,320px)]"
      style={{
        left: "50%",
        transform: "translateX(-50%)",
        ...(below
          ? { top: `calc(${(rect.top + rect.height) * 100}% + 10px)` }
          : { bottom: `calc(${(1 - rect.top) * 100}% + 10px)` }),
      }}
    >
      <div className="cine-glass p-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="cine-label text-cinema-bone">
            {tags.length > 0 ? "Your words" : "This line"}
          </p>
          <button onClick={onClose} className="cine-label hover:text-cinema-bone" type="button">
            Done
          </button>
        </div>

        {tags.length > 0 ? (
          <div className="space-y-3">
            {tags.map((tag, i) => {
              const cfg = block.tag_config?.[tag] ?? {};
              return (
                <label key={tag} className="block">
                  <span className="cine-label">{cfg.label ?? tag.replace(/_/g, " ")}</span>
                  <input
                    ref={i === 0 ? (firstRef as React.RefObject<HTMLInputElement>) : undefined}
                    value={fieldValues[tag] ?? ""}
                    placeholder={cfg.placeholder ?? tag}
                    minLength={cfg.min_chars}
                    maxLength={cfg.max_chars}
                    onChange={(e) => onTagChange(tag, e.target.value)}
                    className="input-field mt-1"
                  />
                </label>
              );
            })}
          </div>
        ) : (
          <textarea
            ref={firstRef as React.RefObject<HTMLTextAreaElement>}
            value={override ?? text}
            rows={2}
            onChange={(e) => onOverrideChange(e.target.value)}
            className="input-field resize-y"
          />
        )}
      </div>
    </div>
  );
}

/** Play/pause, a scrub bar, and a tick for every line in the film — the ticks
 *  double as a table of contents: clicking one jumps to that line and opens it
 *  for editing. */
function Transport({
  playing,
  time,
  duration,
  blocks,
  selectedBlockId,
  onToggle,
  onSeek,
  onPickBlock,
}: {
  playing: boolean;
  time: number;
  duration: number;
  blocks: TextBlock[];
  selectedBlockId: string | null;
  onToggle: () => void;
  onSeek: (seconds: number) => void;
  onPickBlock: (block: TextBlock) => void;
}) {
  const barRef = useRef<HTMLDivElement>(null);
  const pct = duration > 0 ? Math.min(100, (time / duration) * 100) : 0;

  const scrubTo = (clientX: number) => {
    const el = barRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    onSeek(((clientX - r.left) / r.width) * duration);
  };

  return (
    <div className="mt-5 flex w-full max-w-3xl items-center gap-4 px-1">
      <button
        onClick={onToggle}
        aria-label={playing ? "Pause" : "Play"}
        className="flex h-10 w-10 shrink-0 items-center justify-center border border-cinema-hair text-cinema-bone transition-colors hover:border-ember-400 hover:text-ember-300"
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
            e.currentTarget.setPointerCapture(e.pointerId);
            scrubTo(e.clientX);
          }}
          onPointerMove={(e) => {
            if (e.buttons === 1) scrubTo(e.clientX);
          }}
          className="relative h-8 cursor-pointer"
        >
          <div className="absolute top-1/2 h-px w-full -translate-y-1/2 bg-cinema-hair" />
          <div
            className="absolute top-1/2 h-px -translate-y-1/2 bg-ember-400"
            style={{ width: `${pct}%` }}
          />

          {blocks.map((b) => {
            const at = duration > 0 ? ((b.start_time ?? 0) / duration) * 100 : 0;
            const active = b.id === selectedBlockId;
            return (
              <button
                key={b.id}
                type="button"
                title={b.content}
                onClick={(e) => {
                  e.stopPropagation();
                  onPickBlock(b);
                }}
                className={[
                  "absolute top-1/2 h-3 w-[2px] -translate-y-1/2 transition-colors",
                  active ? "bg-ember-300" : "bg-cinema-smoke hover:bg-cinema-bone",
                ].join(" ")}
                style={{ left: `${at}%` }}
              />
            );
          })}

          <div
            className="pointer-events-none absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ember-400"
            style={{ left: `${pct}%` }}
          />
        </div>
      </div>

      <span className="cine-label shrink-0 tabular-nums">
        {formatClock(time)} / {formatClock(duration)}
      </span>
    </div>
  );
}

function formatClock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

