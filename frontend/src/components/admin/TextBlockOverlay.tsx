import { useRef, useCallback, useState, useEffect } from "react";
import { useParams } from "react-router-dom";
import Moveable from "react-moveable";
import { useAdminTemplateStore, beginTemporalGesture, endTemporalGesture } from "@/store/adminTemplateStore";
import { updateTextBlock } from "@/api/admin";
import { toast } from "@/store/toastStore";
import BlockToolbar from "./BlockToolbar";
import { useInkRect } from "./useInkRect";
import type { Font, TextBlock } from "@/types";

interface Props {
  block: TextBlock;
  selected: boolean;
  isPrimary?: boolean;
  containerWidth: number;
  containerHeight: number;
  fontFamily?: string;
  /** Every font the template can use, for the toolbar's font picker. */
  fonts?: Font[];
  /** The frame the composition is drawn in — the box is measured inside it. */
  canvasRef?: React.RefObject<HTMLElement | null>;
  tagValues?: Record<string, string>;
}

export default function TextBlockOverlay({
  block,
  selected,
  isPrimary = false,
  containerWidth,
  containerHeight,
  fontFamily,
  fonts = [],
  canvasRef,
  tagValues = {},
}: Props) {
  const { id: templateId } = useParams<{ id: string }>();
  const { selectBlock, selectBlockMulti, makePrimary, updateBlock, removeBlock, editingBlockId, setEditingBlockId, placingText } =
    useAdminTemplateStore();

  /* A block can vanish from under the editor — deleted in another tab, or on
     another machine. Saving into the gap returned "Text block not found" and
     left a ghost on the canvas that could never be saved again. Drop it and
     say so instead. */
  const handleSaveError = useCallback(
    (err: unknown) => {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 404) {
        removeBlock(block.id);
        setEditingBlockId(null);
        toast.error("That text block no longer exists — it was deleted elsewhere.");
        return;
      }
      console.error("Failed to save block", err);
      toast.error("Couldn't save that change.");
    },
    [block.id, removeBlock, setEditingBlockId],
  );
  const editing = editingBlockId === block.id;
  const editRef = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState(block.content);
  const targetRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  const [measuredHeight, setMeasuredHeight] = useState<number | null>(null);
  const [measuredWidth, setMeasuredWidth] = useState<number | null>(null);
  /* While a gesture is running Moveable owns the element's inline position, so
     the measured rect is held still until it ends — otherwise the two write to
     the same box on alternate frames and it judders. */
  const [gesturing, setGesturing] = useState(false);
  const [lineCount, setLineCount] = useState(1);

  // Force re-render after ref mounts so Moveable can find target
  useEffect(() => {
    if (selected && isPrimary && targetRef.current && !mounted) {
      setMounted(true);
    }
    if (!selected || !isPrimary) setMounted(false);
  }, [selected, isPrimary, mounted]);

  // Open with the block's current words, caret at the end.
  useEffect(() => {
    if (!editing) return;
    setDraft(block.content);
    const el = editRef.current;
    if (!el) return;
    el.focus();
    const end = el.value.length;
    try {
      el.setSelectionRange(end, end);
    } catch {
      /* focus alone is enough */
    }
  }, [editing, block.content]);

  const commitEdit = useCallback(
    (next: string) => {
      setEditingBlockId(null);
      const trimmed = next.replace(/\s+$/, "");
      if (!trimmed || trimmed === block.content) return;
      updateBlock(block.id, { content: trimmed });
      if (templateId) {
        updateTextBlock(templateId, block.id, { content: trimmed }).catch(handleSaveError);
      }
    },
    [block.id, block.content, setEditingBlockId, templateId, updateBlock, handleSaveError],
  );

  /* Anything in {braces} is a customer-fillable tag; everything else is fixed
     text they cannot touch in express mode. Shown live while typing so the
     admin can see what they have just made editable. */
  const draftTags = Array.from(
    new Set(Array.from(draft.matchAll(/\{([^{}]+)\}/g)).map((m) => m[1].trim()).filter(Boolean)),
  );

  // Expand tags for display text
  const displayText = block.content.replace(/\{([^{}]+)\}/g, (_, rawTag) => {
    const tag = rawTag.trim();
    return tagValues[tag] || tag;
  });

  // Match Remotion: fontSize = font_size_ratio * videoHeight (containerHeight here)
  const fontSize = (block.font_size_ratio ?? 0.04) * containerHeight;
  // Match Remotion lineHeight: 1.5 for Indic scripts, 1.2 for others
  const needsExtraPadding = /[\u0A80-\u0AFF\u0900-\u097F]/.test(displayText) || (fontFamily && fontFamily !== "sans-serif");
  const lineHeight = needsExtraPadding ? 1.5 : 1.2;

  /* Measure the text as it actually renders — its width as well as its height.
     The selection box used to be drawn at the block's max_width, which is 80%
     of the frame by default, so a two-word line got a box most of the width of
     the video and the handles sat nowhere near the glyphs. */
  useEffect(() => {
    const el = textRef.current;
    if (!el) return;
    const h = el.scrollHeight;
    setMeasuredHeight(h);
    // scrollWidth of an inline-block is the text's natural width, capped by
    // the max-width we give it — which is the same wrap the renderer applies.
    setMeasuredWidth(Math.ceil(el.scrollWidth));
    setLineCount(Math.max(1, Math.round(h / (fontSize * lineHeight))));
  }, [displayText, fontSize, fontFamily, lineHeight, block.max_width, containerWidth, block.text_align, block.letter_spacing, block.font_weight]);

  /* A line box is taller than the letters in it: CSS line-height adds half its
     extra above the first line and half below the last (the leading). Drawing
     the selection at the line box therefore left a margin round the text that
     grew with the font — which is why the box looked wrong, and increasingly
     wrong as the type was scaled. These two numbers convert between the line
     box the renderer lays out and the ink the author sees.

     `extraPad` is part of the same conversion: the composition draws the
     wrapper at `y - extraPad`, so the ink sits that much lower than position_y
     suggests, and it is also proportional to the font size. */
  const extraPad = needsExtraPadding ? fontSize * 0.25 : 0;
  const halfLeading = ((lineHeight - 1) * fontSize) / 2;
  /** Distance from the block's position_y down to the top of the letters. */
  const inkOffsetY = halfLeading - extraPad;

  const maxWidthPx = block.max_width * containerWidth;
  /* The box hugs the text. The alignment maths below is unchanged by this:
     for centre, wrapperLeft = x − maxW/2 and the text sits at
     wrapperLeft + (maxW − textW)/2 = x − textW/2 — the same formula with the
     text's own width. Right and left work out the same way, so swapping the
     width in keeps every position calculation correct. */
  /* Measured from the text the composition actually drew. `derived*` below is
     the fallback for the moment before the Player has painted the block. */
  const ink = useInkRect(block.id, canvasRef ?? { current: null }, gesturing);
  const derivedWidth = Math.min(measuredWidth ?? maxWidthPx, maxWidthPx);
  const lineBoxHeight = measuredHeight ?? Math.max(24, fontSize * lineHeight);
  const derivedHeight = Math.max(8, lineBoxHeight - halfLeading * 2);
  const rawLeft = block.position_x * containerWidth;
  const derivedLeft =
    block.text_align === "center"
      ? rawLeft - derivedWidth / 2
      : block.text_align === "right"
        ? rawLeft - derivedWidth
        : rawLeft;
  const derivedTop = block.position_y * containerHeight + inkOffsetY;

  const boxLeft = ink ? ink.left : derivedLeft;
  const boxTop = ink ? ink.top : derivedTop;
  const boxWidth = ink ? ink.width : derivedWidth;
  const boxHeight = ink ? ink.height : derivedHeight;

  /* Where the measured box sits relative to what the block stores. Gestures
     report the box's new corner, and this converts it back to position_x/y
     without having to model the composition's layout — the offset is simply
     whatever the measurement says it currently is. */
  const offsetX = boxLeft - derivedLeft;
  const offsetY = boxTop - derivedTop;

  const label = block.content.replace(/\{([^{}]+)\}/g, (_, t) => t.trim()).slice(0, 40);

  // Persist position for one or all selected blocks
  const persist = useCallback(async () => {
    if (!templateId) return;
    const store = useAdminTemplateStore.getState();
    const ids = store.selectedBlockIds.length > 1 ? store.selectedBlockIds : [block.id];
    const blocks = store.template?.text_blocks ?? [];
    await Promise.all(
      ids.map(async (bid) => {
        const updated = blocks.find((b) => b.id === bid);
        if (!updated) return;
        try {
          await updateTextBlock(templateId, bid, {
            position_x: updated.position_x,
            position_y: updated.position_y,
            max_width: updated.max_width,
            font_size_ratio: updated.font_size_ratio,
            rotation: updated.rotation,
          });
        } catch (err) {
          console.error("Failed to save block position", err);
        }
      })
    );
  }, [templateId, block.id]);

  // Alignment helpers
  const alignBlock = useCallback((axis: "left" | "center" | "right" | "vcenter") => {
    let updates: Partial<TextBlock> = {};
    switch (axis) {
      case "left":
        updates.position_x = block.text_align === "center"
          ? block.max_width / 2
          : block.text_align === "right"
            ? block.max_width
            : 0;
        break;
      case "center":
        updates.position_x = block.text_align === "center"
          ? 0.5
          : block.text_align === "right"
            ? 1 - block.max_width / 2
            : block.max_width / 2;
        // For center alignment, always set position_x to 0.5
        updates.position_x = 0.5;
        break;
      case "right":
        updates.position_x = block.text_align === "center"
          ? 1 - block.max_width / 2
          : block.text_align === "right"
            ? 1
            : 1 - block.max_width;
        break;
      case "vcenter": {
        const halfHeight = boxHeight / containerHeight / 2;
        updates.position_y = 0.5 - halfHeight;
        break;
      }
    }
    updateBlock(block.id, updates);
    // Persist after alignment
    setTimeout(() => {
      if (!templateId) return;
      const store = useAdminTemplateStore.getState();
      const b = store.template?.text_blocks?.find((x) => x.id === block.id);
      if (b) {
        updateTextBlock(templateId, block.id, {
          position_x: b.position_x,
          position_y: b.position_y,
        }).catch(console.error);
      }
    }, 50);
  }, [block, boxHeight, containerHeight, containerWidth, templateId, updateBlock]);

  // Track original positions of all selected blocks at drag start
  const dragOriginsRef = useRef<Record<string, { posX: number; posY: number }>>({});

  return (
    <>
      {/* Target element with hidden text for measurement */}
      <div
        ref={targetRef}
        data-block-id={block.id}
        onDoubleClick={(e) => {
          e.stopPropagation();
          setEditingBlockId(block.id);
        }}
        onMouseDown={(e) => {
          e.stopPropagation();
          if (editing) return; // let the caret land where it was clicked
          const store = useAdminTemplateStore.getState();
          if (!e.shiftKey && store.selectedBlockIds.includes(block.id)) {
            if (store.selectedBlockIds[0] !== block.id) makePrimary(block.id);
            return;
          }
          selectBlockMulti(block.id, e.shiftKey);
        }}
        style={{
          position: "absolute",
          left: boxLeft,
          top: boxTop,
          width: boxWidth,
          /* Explicit height, or the box would take its size from the measuring
             child below — which is a line box, leading and all, and the whole
             point here is to sit on the letters instead. */
          height: boxHeight,
          /* While placing, the overlays step out of the way. They sit on top of
             the frame and stop propagation to own their drags, so an armed
             click that landed on an existing block was swallowed — and on most
             templates the blocks cover the part of the frame you want to click. */
          pointerEvents: placingText ? "none" : "auto",
          transform: block.rotation ? `rotate(${block.rotation}deg)` : undefined,
        }}
        className={selected ? "" : "group/block cursor-pointer"}
      >
        {/* Hidden text for measurement — matches Remotion's render style, so
            what is measured is what will be drawn. Pulled up by the leading so
            its letters line up with the box, which has had that leading
            trimmed off. Absolutely positioned so it cannot push the box
            around. */}
        <div
          ref={textRef}
          style={{
            /* Absolute so it cannot size the box, and shrink-wrapped (no
               width) so scrollWidth still reports the text's own width — the
               box's width is derived from it, so giving this 100% width would
               make the two define each other. */
            position: "absolute",
            top: -halfLeading,
            left: 0,
            fontSize,
            fontFamily: fontFamily || "sans-serif",
            fontWeight: (block.font_weight as React.CSSProperties["fontWeight"]) || undefined,
            letterSpacing: block.letter_spacing ? `${block.letter_spacing * fontSize}px` : undefined,
            lineHeight,
            textAlign: block.text_align as CanvasTextAlign,
            color: "transparent",
            wordBreak: "break-word",
            whiteSpace: "pre-wrap",
            pointerEvents: "none",
            userSelect: "none",
            // inline-block so scrollWidth reports the text's own width rather
            // than the width of the box it happens to sit in.
            display: "inline-block",
            maxWidth: maxWidthPx,
          }}
        >
          {displayText}
        </div>

        {/* Typing on the block itself, in the block's own type — same idea as
            the customer studio's on-frame editor, so what you see while typing
            is what the frame will show. */}
        {editing && (
          <>
            <textarea
              ref={editRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={() => commitEdit(draft)}
              onMouseDown={(e) => e.stopPropagation()}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  commitEdit(draft);
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  setEditingBlockId(null);
                }
              }}
              rows={Math.max(1, draft.split("\n").length)}
              style={{
                fontSize,
                fontFamily: fontFamily || "sans-serif",
                lineHeight,
                textAlign: block.text_align as CanvasTextAlign,
                color: block.text_color || "#FFFFFF",
                width: "100%",
                background: "rgba(0,0,0,0.45)",
                border: "none",
                outline: "2px solid #6366f1",
                borderRadius: 4,
                resize: "none",
                overflow: "hidden",
                padding: 0,
                position: "absolute",
                inset: 0,
                zIndex: 40,
              }}
            />
            <div
              className="absolute top-full left-0 mt-1 flex flex-wrap items-center gap-1 rounded bg-black/80 px-2 py-1 text-[10px] text-white/70 z-40"
              onMouseDown={(e) => e.stopPropagation()}
            >
              {draftTags.length > 0 ? (
                <>
                  <span className="text-white/50">Customer fills:</span>
                  {draftTags.map((t) => (
                    <span key={t} className="rounded bg-primary-600/80 px-1.5 py-0.5 text-white">
                      {t}
                    </span>
                  ))}
                </>
              ) : (
                <span className="text-white/50">Wrap a word in {"{braces}"} to let the customer fill it</span>
              )}
            </div>
          </>
        )}

        {/* Label tooltip above selected block */}
        {selected && (
          <div
            className="absolute bottom-full left-0 mb-1 px-1.5 py-0.5 rounded text-[10px] whitespace-nowrap pointer-events-none max-w-[220px] truncate"
            style={{
              color: "#c7d2fe",
              background: "rgba(0,0,0,0.65)",
              zIndex: 20,
            }}
          >
            {label}
          </div>
        )}

        {/* Everything for the selected block, on the block. Alignment used to
            be alone here; colour, size, font, weight and the two animations
            have joined it, so the common edits no longer mean crossing to the
            panel and back to judge each one. */}
        {selected && isPrimary && !editing && (
          <BlockToolbar
            block={block}
            fonts={fonts}
            anchorRef={targetRef}
            onAlign={alignBlock}
            onChange={(patch) => {
              updateBlock(block.id, patch);
              if (templateId) updateTextBlock(templateId, block.id, patch).catch(handleSaveError);
            }}
          />
        )}

        {/* Hover border for unselected */}
        {!selected && (
          <div className="absolute inset-0 border border-dashed border-transparent group-hover/block:border-white/50 rounded-sm transition-colors" />
        )}

        {/* Selection border for non-primary selected blocks (no Moveable handles) */}
        {selected && !isPrimary && (
          <div className="absolute inset-0 border-2 border-primary-400 rounded-sm pointer-events-none" />
        )}
      </div>

      {/* react-moveable — only for primary selected block (drag handle owner) */}
      {selected && isPrimary && targetRef.current && (
        <Moveable
          target={targetRef}
          draggable
          resizable
          rotatable
          throttleDrag={0}
          throttleResize={0}
          throttleRotate={0}
          keepRatio={false}
          renderDirections={["nw", "n", "ne", "w", "e", "sw", "s", "se"]}
          bounds={{
            left: 0,
            top: 0,
            right: containerWidth,
            bottom: containerHeight,
          }}
          onDragStart={() => {
            setGesturing(true);
            beginTemporalGesture();
            const store = useAdminTemplateStore.getState();
            const origins: Record<string, { posX: number; posY: number }> = {};
            const allBlocks = store.template?.text_blocks ?? [];
            for (const bid of store.selectedBlockIds) {
              const b = allBlocks.find((x) => x.id === bid);
              if (b) origins[bid] = { posX: b.position_x, posY: b.position_y };
            }
            dragOriginsRef.current = origins;
          }}
          onDrag={({ target, left, top }) => {
            target.style.left = `${left}px`;
            target.style.top = `${top}px`;
            const w = (target as HTMLElement).offsetWidth || 0;
            const lx = left - offsetX;
            const posX =
              block.text_align === "center"
                ? (lx + w / 2) / containerWidth
                : block.text_align === "right"
                  ? (lx + w) / containerWidth
                  : lx / containerWidth;
            const newPosX = Math.max(0, Math.min(1, posX));
            // Inverse of boxTop above. Without the offset a block crept by
            // `extraPad` on every drag, further the larger the font.
            // `top` is the measured box's corner; offsetY is how far that sits
            // from where position_y is stored, as measured this frame.
            const newPosY = Math.max(0, Math.min(1, (top - offsetY) / containerHeight));
            updateBlock(block.id, { position_x: newPosX, position_y: newPosY });

            // Move other selected blocks by same delta
            const origins = dragOriginsRef.current;
            const myOrigin = origins[block.id];
            if (myOrigin && Object.keys(origins).length > 1) {
              const deltaX = newPosX - myOrigin.posX;
              const deltaY = newPosY - myOrigin.posY;
              for (const [bid, orig] of Object.entries(origins)) {
                if (bid === block.id) continue;
                updateBlock(bid, {
                  position_x: Math.max(0, Math.min(1, orig.posX + deltaX)),
                  position_y: Math.max(0, Math.min(1, orig.posY + deltaY)),
                });
              }
            }
          }}
          onDragEnd={() => {
            setGesturing(false);
            endTemporalGesture();
            dragOriginsRef.current = {};
            persist();
          }}
          onResizeStart={() => {
            setGesturing(true);
            beginTemporalGesture();
          }}
          onResize={({ target, width, height, drag }) => {
            target.style.width = `${width}px`;
            target.style.height = `${height}px`;
            target.style.left = `${drag.left}px`;
            target.style.top = `${drag.top}px`;
            const rx = drag.left - offsetX;
            const posX =
              block.text_align === "center"
                ? (rx + width / 2) / containerWidth
                : block.text_align === "right"
                  ? (rx + width) / containerWidth
                  : rx / containerWidth;
            updateBlock(block.id, {
              position_x: Math.max(0, Math.min(1, posX)),
              position_y: Math.max(0, Math.min(1, (drag.top - offsetY) / containerHeight)),
              max_width: Math.max(0.05, Math.min(1, width / containerWidth)),
              /* The box is fontSize × lineHeight × lines tall, so mapping its
                 height straight onto font_size_ratio inflated the type by the
                 line height on the first pixel of a drag — and by several times
                 that on a wrapped block. Divide it back out. */
              /* Scale the type by however much the box grew. Deriving a font
                 size from the box's height needs a model of the line box, the
                 leading and the wrap; multiplying the current size by the ratio
                 of new height to old needs none of that, and the box was
                 measured from the drawn text a frame ago. */
              font_size_ratio: Math.max(
                0.005,
                Math.min(0.5, block.font_size_ratio * (height / Math.max(1, boxHeight))),
              ),
            });
          }}
          onResizeEnd={() => {
            setGesturing(false);
            endTemporalGesture();
            persist();
          }}
          onRotateStart={() => {
            beginTemporalGesture();
          }}
          onRotate={({ target, rotate }) => {
            target.style.transform = `rotate(${rotate}deg)`;
            updateBlock(block.id, { rotation: rotate });
          }}
          onRotateEnd={() => {
            endTemporalGesture();
            persist();
          }}
        />
      )}
    </>
  );
}
