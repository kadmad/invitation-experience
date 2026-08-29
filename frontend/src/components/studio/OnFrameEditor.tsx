import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import TranslitWord, { type WordCandidates } from "@/components/common/TranslitWord";
import { blockRect, blockTags, isPureTagBlock } from "./blockGeometry";
import type { TextBlock } from "@/types";

export interface FrameTypography {
  /** Family name the composition is rendering this block with. */
  fontFamily: string;
  /** Font size in composition pixels (before the stage's display scale). */
  fontSizePx: number;
  color: string;
  textAlign: "left" | "center" | "right";
  letterSpacingPx: number;
  fontWeight: string | undefined;
}

interface Props {
  block: TextBlock;
  /** The block's text as it currently reads on the film — converted script and
   *  all, for measuring where the field goes. */
  text: string;
  /** The same line in the Latin the customer typed. What a whole-line field
   *  edits, so advanced mode holds what was typed rather than the conversion. */
  rawText?: string;
  type: FrameTypography;
  /** Composition px -> rendered px. */
  scale: number;
  tagValues: Record<string, string>;
  /** Latin text the customer actually typed, per tag. In a regional-script
   *  film this differs from what is on the frame, which is the converted
   *  script — the field has to show what they typed, not the conversion. */
  rawValues: Record<string, string>;
  override?: string;
  /** Express fills the blanks; advanced rewrites whole lines. */
  mode: "express" | "advanced";
  isRegionalFont: boolean;
  candidates: Record<string, WordCandidates[]>;
  candidateIndices: Record<string, number[]>;
  onCandidateSelect: (tag: string, wordIdx: number, candidateIdx: number) => void;
  /** The same, for the words of a whole-line override in advanced mode. */
  blockCandidates?: WordCandidates[];
  blockCandidateIndices?: number[];
  onBlockCandidateSelect?: (wordIdx: number, candidateIdx: number) => void;
  onTagChange: (tag: string, value: string) => void;
  onOverrideChange: (value: string) => void;
  onClose: () => void;
  onStep: (delta: number) => void;
}

/**
 * Editing a line, on the line.
 *
 * The field is drawn at the block's own position and set in the block's own
 * font, size, colour, alignment, tracking and weight — the values the admin
 * chose for that block, read straight off the render props — so typing looks
 * like typing on the finished film rather than filling in a form beside it.
 *
 * Three shapes, decided by what the block actually is:
 *
 *  - one tag and nothing else ("{bride_name}") — a single field lying exactly
 *    over the words it replaces;
 *  - static text mixed with tags ("together with {groom_name}") — the same
 *    on-frame field per tag, stacked, because the customer owns only parts of
 *    that sentence and needs to know which part;
 *  - no tags at all — one field over the whole line, which writes a block
 *    override.
 *
 * For Hindi/Gujarati films the field holds the Latin the customer types while
 * the frame behind shows the converted script, and the per-word alternatives
 * from Google Input Tools sit right under the field so a wrong spelling is
 * fixed where it is seen.
 */
export default function OnFrameEditor({
  block,
  text,
  rawText,
  type,
  scale,
  tagValues,
  rawValues,
  override,
  mode,
  isRegionalFont,
  candidates,
  candidateIndices,
  onCandidateSelect,
  blockCandidates,
  blockCandidateIndices,
  onBlockCandidateSelect,
  onTagChange,
  onOverrideChange,
  onClose,
  onStep,
}: Props) {
  const tags = useMemo(() => Array.from(new Set(blockTags(block))), [block]);
  const rect = blockRect(block, text);
  /* Which end of the frame the controls dock at.
     They are pinned to an edge rather than hung under the field — under it they
     covered the next line's hit target and jumped about as the selection moved.
     But a phone's frame is short, so a line low in it collides with a strip at
     the foot: the spelling chips and the field end up on top of each other.
     Dock at the opposite end from the line being edited, and there is always
     room for both. */
  const dockTop = rect.top + rect.height > 0.55;
  const firstRef = useRef<HTMLInputElement>(null);
  const [focusedTag, setFocusedTag] = useState<string | null>(tags[0] ?? null);

  useLayoutEffect(() => {
    const el = firstRef.current;
    if (!el) return;
    el.focus();
    // Caret at the end of what is already there, not a select-all. Selecting
    // the whole value means the first keystroke wipes a name the customer may
    // only have wanted to correct one letter of.
    const end = el.value.length;
    try {
      el.setSelectionRange(end, end);
    } catch {
      // Some input types refuse setSelectionRange; focus alone is enough.
    }
  }, [block.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab") {
        e.preventDefault();
        onStep(e.shiftKey ? -1 : 1);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, onStep]);

  // Everything below is sized in rendered pixels: the composition's own metrics
  // multiplied by the stage's display scale, so the field tracks the film at
  // any player size.
  // Floor of 16px: below that iOS zooms the whole page in on focus, which
  // throws the frame off-screen mid-edit. Above it, the block's real optical
  // size is used unchanged.
  const fontPx = Math.max(16, type.fontSizePx * scale);

  // The block's colour was chosen to sit on that template's artwork, not on an
  // input. Pale gold on ivory artwork — a very common invitation pairing —
  // becomes unreadable the moment it is a text field, so the field carries a
  // scrim taken from the opposite end of the text's own luminance.
  //
  // The visible box is deliberately confined to this component: it exists
  // while a line is being typed into and at no other time. On the frame at
  // rest, and in playback, the words are just the film.
  const light = isLightColor(type.color);
  const fieldStyle: React.CSSProperties = {
    fontFamily: type.fontFamily,
    fontSize: fontPx,
    color: type.color,
    textAlign: type.textAlign,
    letterSpacing: type.letterSpacingPx ? `${type.letterSpacingPx * scale}px` : undefined,
    fontWeight: type.fontWeight as React.CSSProperties["fontWeight"],
    lineHeight: 1.25,
    background: light ? "rgba(24,20,17,0.55)" : "rgba(255,255,255,0.72)",
    textShadow: light ? "0 1px 2px rgba(0,0,0,0.45)" : "none",
  };

  /* Which of the three shapes this block edits as.
     In express mode only the tags are the customer's to change, so a block with
     no tags is not editable at all — it is the designer's line. In advanced the
     whole line is a single field, tags included, because that is what advanced
     means. */
  const wholeLine = mode === "advanced";
  const single = !wholeLine && tags.length === 1 && isPureTagBlock(block) && override === undefined;
  /* Which words the spelling strip is offering.
     Editing a whole line means every word in it is the customer's, so the strip
     follows the line rather than one tag inside it — "tanu {weds} manu" offered
     alternatives for "weds" alone until this, which is no use when the names
     either side are the ones that get spelled wrongly. */
  const activeTag = focusedTag ?? tags[0] ?? null;
  const activeCandidates = wholeLine ? blockCandidates : activeTag ? candidates[activeTag] : undefined;
  const activeIndices = wholeLine ? blockCandidateIndices : activeTag ? candidateIndices[activeTag] : undefined;
  const pickCandidate = (wordIdx: number, candidateIdx: number) => {
    if (wholeLine) onBlockCandidateSelect?.(wordIdx, candidateIdx);
    else if (activeTag) onCandidateSelect(activeTag, wordIdx, candidateIdx);
  };

  return (
    <>
    <div
      className="absolute z-30"
      style={{
        left: `${rect.left * 100}%`,
        top: `${rect.top * 100}%`,
        width: `${rect.width * 100}%`,
      }}
    >
      {!wholeLine ? (
        <div className={single ? "" : "space-y-1"}>
          {tags.map((tag, i) => (
            <div key={tag} className="relative">
              {!single && (
                <span className="pointer-events-none absolute -top-3.5 left-0 rounded-sm bg-lumen-ink/90 px-2 py-0.5 text-[10px] font-semibold tracking-[0.01em] text-white">
                  {block.tag_config?.[tag]?.label ?? tag.replace(/_/g, " ")}
                </span>
              )}
              <input
                ref={i === 0 ? firstRef : undefined}
                value={rawValues[tag] ?? ""}
                placeholder={block.tag_config?.[tag]?.placeholder ?? tag.replace(/_/g, " ")}
                minLength={block.tag_config?.[tag]?.min_chars}
                maxLength={block.tag_config?.[tag]?.max_chars}
                onChange={(e) => onTagChange(tag, e.target.value)}
                onFocus={() => setFocusedTag(tag)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") onClose();
                }}
                style={fieldStyle}
                className="w-full rounded-lg border-0 px-2 py-1.5 caret-aurora-500 outline-none ring-2 ring-aurora-500 backdrop-blur-[3px] placeholder:opacity-50 focus:ring-aurora-500 focus:ring-offset-0"
              />
            </div>
          ))}
        </div>
      ) : (
        <textarea
          ref={firstRef as unknown as React.RefObject<HTMLTextAreaElement>}
          value={override ?? rawText ?? text}
          rows={Math.min(3, (override ?? rawText ?? text).split("\n").length)}
          onChange={(e) => onOverrideChange(e.target.value)}
          style={fieldStyle}
          className="w-full resize-none rounded-lg border-0 px-2 py-1.5 caret-aurora-500 outline-none ring-2 ring-aurora-500 backdrop-blur-[3px] focus:ring-aurora-500"
        />
      )}

    </div>

    {/* Controls live in a strip at the foot of the frame, not under the field.
        Hanging them off the field put them on top of whatever line came next
        and swallowed the clicks meant for it — and their position jumped
        around with every block. */}
    <div
      className={`pointer-events-none absolute inset-x-0 z-40 flex items-center gap-1.5 p-3 ${
        dockTop ? "top-0 flex-col-reverse" : "bottom-0 flex-col"
      }`}
    >
      {/* Spelling alternatives for the field being typed into — beside the
          words rather than in a side panel, so the choice is made where the
          word is read. */}
      {isRegionalFont && activeCandidates && activeCandidates.length > 0 && (
        /* Above the Done row below it: that row is a later sibling
           in the same stacking context, so without this the open spelling list
           was painted behind it. */
        <div className="pointer-events-auto relative z-50 flex max-w-full flex-wrap items-center justify-center gap-1 rounded-full bg-white/95 px-3 py-1.5 shadow-md backdrop-blur">
          <span className="text-[11px] tracking-[0.01em] text-lumen-muted">Spelling</span>
          {activeCandidates.map((wc, wordIdx) => (
            <TranslitWord
              key={wordIdx}
              word={wc}
              selectedIndex={activeIndices?.[wordIdx] ?? 0}
              onSelect={(idx) => pickCandidate(wordIdx, idx)}
              /* Open away from the frame's edge: upward when the chips are at
                 the foot, downward when they have moved to the top, or the list
                 falls outside the frame and is clipped. */
              placement={dockTop ? "down" : "up"}
            />
          ))}
        </div>
      )}

      {/* Just Done. Prev/Next were a third and a fourth target on a strip
          that sits over the video, for a walk between lines nobody asked for —
          the lines are right there on the frame to be tapped. Tab still steps
          for keyboard use. */}
      <div className="pointer-events-auto relative z-40 flex items-center justify-center">
        <button
          type="button"
          onClick={onClose}
          className="flex min-h-10 items-center rounded-full bg-lumen-ink/90 px-6 text-[13px] font-medium tracking-[0.01em] text-white shadow-sm backdrop-blur hover:bg-lumen-ink"
        >
          Done
        </button>
      </div>
    </div>
    </>
  );
}

/** Rough perceptual luminance of a hex colour, used only to decide whether a
 *  field needs a dark or a light scrim behind it. */
function isLightColor(hex: string): boolean {
  const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(hex.trim());
  if (!m) return true; // unknown colour: assume light text on artwork
  let h = m[1];
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 > 0.55;
}
