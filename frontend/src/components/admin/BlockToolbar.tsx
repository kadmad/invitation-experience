import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ANIMATION_TYPES, ANIMATION_OUT_TYPES, FONT_WEIGHTS, QUICK_COLORS } from "./blockOptions";
import type { Font, TextBlock } from "@/types";

interface Props {
  block: TextBlock;
  fonts: Font[];
  /** The block's own element on the canvas — the toolbar hangs off its box. */
  anchorRef: React.RefObject<HTMLElement | null>;
  onChange: (patch: Partial<TextBlock>) => void;
  onAlign: (mode: "left" | "center" | "right" | "vcenter") => void;
}

type Popover = null | "color" | "size" | "font" | "weight" | "animate";

/**
 * The controls for the selected block, on the block.
 *
 * These are the attributes you reach for while looking at the frame — colour,
 * size, font, weight, alignment, and how the line enters and leaves. Having
 * them here means the loop is "see it, change it, see it", instead of crossing
 * to a panel and back to judge every adjustment.
 *
 * What is deliberately *not* here: timing, per-tag configuration (labels,
 * placeholders, limits), transliteration overrides and bulk operations. Those
 * are set once and read rarely, and a floating strip is a poor place to fill in
 * a form — they stay in the side panel.
 */
export default function BlockToolbar({ block, fonts, anchorRef, onChange, onAlign }: Props) {
  const [open, setOpen] = useState<Popover>(null);
  const ref = useRef<HTMLDivElement>(null);
  const [rect, setRect] = useState<DOMRect | null>(null);

  /* The toolbar is portalled to <body> and positioned against the block's box.
     It used to render inside the canvas, which is overflow:hidden — so a
     popover with more than a few rows in it was cut off at the edge of the
     video instead of opening over the page. Nothing about the controls should
     be limited by the size of the frame being edited.

     The box is re-read every frame rather than on an event: the block moves
     under drag and resize handled by Moveable, and the canvas itself moves on
     zoom and scroll, none of which fire something convenient to listen to. It
     is one getBoundingClientRect for the one selected block. */
  useLayoutEffect(() => {
    let raf = 0;
    const tick = () => {
      const el = anchorRef.current;
      if (el) {
        const r = el.getBoundingClientRect();
        setRect((prev) =>
          !prev || prev.top !== r.top || prev.left !== r.left || prev.width !== r.width || prev.bottom !== r.bottom
            ? r
            : prev,
        );
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [anchorRef]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(null);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const toggle = (p: Popover) => setOpen((cur) => (cur === p ? null : p));
  const sizePct = Math.round((block.font_size_ratio ?? 0.04) * 1000) / 10;
  const fontName = fonts.find((f) => f.id === block.font_id)?.name ?? "Default";
  const animIn = ANIMATION_TYPES.find((a) => a.value === (block.animation_type || "none"))?.label ?? "None";
  const animOut = ANIMATION_OUT_TYPES.find((a) => a.value === (block.animation_out || "none"))?.label ?? "None";

  if (!rect) return null;

  // Keep it on screen: centred under the block, nudged in from either edge, and
  // flipped above when there is no room below.
  const WIDTH = 340;
  const left = Math.min(Math.max(rect.left + rect.width / 2, WIDTH / 2 + 8), window.innerWidth - WIDTH / 2 - 8);
  const below = window.innerHeight - rect.bottom > 260;
  const top = below ? rect.bottom + 8 : Math.max(8, rect.top - 8);

  return createPortal(
    <div
      ref={ref}
      data-block-toolbar
      className="fixed z-[70]"
      style={{
        left,
        top,
        transform: `translateX(-50%)${below ? "" : " translateY(-100%)"}`,
      }}
      onMouseDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <div className={`flex ${below ? "flex-col" : "flex-col-reverse"}`}>
      <div className="flex items-center gap-0.5 rounded-lg bg-neutral-900/95 px-1 py-1 shadow-xl ring-1 ring-white/10 backdrop-blur">
        {/* colour */}
        <Btn title="Colour" onClick={() => toggle("color")} active={open === "color"}>
          <span
            className="block h-3.5 w-3.5 rounded-full ring-1 ring-white/40"
            style={{ background: block.text_color || "#FFFFFF" }}
          />
        </Btn>

        {/* size */}
        <Btn title="Size" onClick={() => toggle("size")} active={open === "size"}>
          <span className="text-[11px] font-semibold leading-none">{sizePct}</span>
        </Btn>

        {/* font */}
        <Btn title={`Font — ${fontName}`} onClick={() => toggle("font")} active={open === "font"}>
          <span className="text-[12px] font-serif leading-none">Aa</span>
        </Btn>

        {/* weight */}
        <Btn title="Weight" onClick={() => toggle("weight")} active={open === "weight"}>
          <span className="text-[12px] font-bold leading-none">B</span>
        </Btn>

        <Divider />

        {/* alignment — unchanged behaviour, now beside everything else */}
        <Btn title="Align left" onClick={() => onAlign("left")}>
          <Icon d="M3 4v16M7 8h10M7 12h14M7 16h8" />
        </Btn>
        <Btn title="Align centre" onClick={() => onAlign("center")}>
          <Icon d="M12 4v16M5 8h14M3 12h18M7 16h10" />
        </Btn>
        <Btn title="Align right" onClick={() => onAlign("right")}>
          <Icon d="M21 4v16M7 8h10M3 12h14M9 16h8" />
        </Btn>
        <Btn title="Centre vertically" onClick={() => onAlign("vcenter")}>
          <Icon d="M3 12h18M8 8v8M16 8v8" />
        </Btn>

        <Divider />

        {/* animation */}
        <button
          type="button"
          title={`In: ${animIn} · Out: ${animOut}`}
          onClick={() => toggle("animate")}
          className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] transition ${
            open === "animate" ? "bg-white/20 text-white" : "text-white/70 hover:bg-white/10 hover:text-white"
          }`}
        >
          <Icon d="M13 10V3L4 14h7v7l9-11h-7z" />
          <span className="max-w-[86px] truncate">{animIn === "None" ? "Animate" : animIn}</span>
        </button>
      </div>

      {open && (
        <div
          className={`rounded-lg bg-neutral-900/97 p-2.5 shadow-xl ring-1 ring-white/10 backdrop-blur ${
            below ? "mt-1" : "mb-1 order-first"
          }`}
        >
          {open === "color" && (
            <div className="w-[188px]">
              <div className="grid grid-cols-5 gap-1.5">
                {QUICK_COLORS.map((c) => (
                  <button
                    key={c}
                    title={c}
                    onClick={() => onChange({ text_color: c })}
                    className={`h-6 w-6 rounded-full ring-1 transition ${
                      (block.text_color || "").toUpperCase() === c
                        ? "ring-2 ring-primary-400"
                        : "ring-white/25 hover:ring-white/60"
                    }`}
                    style={{ background: c }}
                  />
                ))}
              </div>
              <label className="mt-2 flex items-center gap-2 text-[11px] text-white/70">
                <input
                  type="color"
                  value={block.text_color || "#FFFFFF"}
                  onChange={(e) => onChange({ text_color: e.target.value })}
                  className="h-6 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
                />
                Custom
              </label>
            </div>
          )}

          {open === "size" && (
            <div className="w-[188px]">
              <div className="flex items-center justify-between text-[11px] text-white/70">
                <span>Size</span>
                <span className="tabular-nums text-white">{sizePct}% of height</span>
              </div>
              <input
                type="range"
                min={1}
                max={20}
                step={0.1}
                value={sizePct}
                onChange={(e) => onChange({ font_size_ratio: parseFloat(e.target.value) / 100 })}
                className="mt-2 w-full accent-primary-500"
              />
            </div>
          )}

          {open === "font" && (
            <div className="max-h-64 w-[188px] overflow-y-auto">
              <Row active={!block.font_id} onClick={() => onChange({ font_id: null })}>
                Template default
              </Row>
              {fonts.map((f) => (
                <Row key={f.id} active={block.font_id === f.id} onClick={() => onChange({ font_id: f.id })}>
                  {f.name}
                </Row>
              ))}
            </div>
          )}

          {open === "weight" && (
            <div className="w-[150px]">
              {FONT_WEIGHTS.map((w) => (
                <Row
                  key={w.value}
                  active={(block.font_weight || "") === w.value}
                  onClick={() => onChange({ font_weight: w.value || null })}
                >
                  {w.label}
                </Row>
              ))}
            </div>
          )}

          {open === "animate" && (
            <div className="flex gap-3">
              <div className="max-h-64 w-[150px] overflow-y-auto">
                <p className="mb-1 px-1 text-[10px] uppercase tracking-wide text-white/40">In</p>
                {ANIMATION_TYPES.map((a) => (
                  <Row
                    key={a.value}
                    active={(block.animation_type || "none") === a.value}
                    onClick={() => onChange({ animation_type: a.value })}
                  >
                    {a.label}
                  </Row>
                ))}
              </div>
              <div className="max-h-64 w-[150px] overflow-y-auto">
                <p className="mb-1 px-1 text-[10px] uppercase tracking-wide text-white/40">Out</p>
                {ANIMATION_OUT_TYPES.map((a) => (
                  <Row
                    key={a.value}
                    active={(block.animation_out || "none") === a.value}
                    onClick={() => onChange({ animation_out: a.value })}
                  >
                    {a.label}
                  </Row>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
      </div>
    </div>,
    document.body,
  );
}

function Btn({
  children,
  title,
  onClick,
  active,
}: {
  children: React.ReactNode;
  title: string;
  onClick: () => void;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={`flex h-7 w-7 items-center justify-center rounded transition ${
        active ? "bg-white/20 text-white" : "text-white/70 hover:bg-white/10 hover:text-white"
      }`}
    >
      {children}
    </button>
  );
}

function Row({
  children,
  active,
  onClick,
}: {
  children: React.ReactNode;
  active?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`block w-full truncate rounded px-2 py-1 text-left text-[12px] transition ${
        active ? "bg-primary-600 text-white" : "text-white/80 hover:bg-white/10"
      }`}
    >
      {children}
    </button>
  );
}

function Divider() {
  return <span className="mx-0.5 h-4 w-px bg-white/15" />;
}

function Icon({ d }: { d: string }) {
  return (
    <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d={d} />
    </svg>
  );
}
