import { useEffect, useRef, useState } from "react";

export interface InkRect {
  /** Container-relative, in px. */
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * The box the letters actually occupy on screen.
 *
 * Everything here is measured rather than derived. Earlier versions rebuilt the
 * box from the block's stored values — position, max_width, font_size_ratio,
 * line-height — and were wrong in ways that scaled with the font, because the
 * reconstruction has to reproduce every detail of how the composition lays a
 * line out (alignment, wrap, padding, the extra leading Indic faces get) and
 * any one of them being slightly off shows as the box drifting off the text.
 *
 * So it asks the DOM instead. `AnimatedTextBlock` tags its wrapper with
 * `data-rt-block`, and this reads that element's real client rect — which
 * already includes any animation transform — then trims the line box down to
 * the glyphs using the font's own metrics from a canvas.
 *
 * Two subtleties:
 *
 *  - `actualBoundingBoxAscent/Descent` are the *ink* extents of the string in
 *    that exact font and size, so a face whose capitals sit low in the em box
 *    gets a box on its capitals, not on the em.
 *  - it re-reads every animation frame. The element moves under drag, resize,
 *    zoom, scroll and playback, none of which fire an event worth listening to,
 *    and one getBoundingClientRect for the selected block is cheap.
 */
export function useInkRect(
  blockId: string,
  containerRef: React.RefObject<HTMLElement | null>,
  /** Held still while the author is dragging: during a gesture Moveable owns
   *  the element's position, and re-applying a measurement would fight it. */
  frozen: boolean,
): InkRect | null {
  const [rect, setRect] = useState<InkRect | null>(null);
  const frozenRef = useRef(frozen);
  frozenRef.current = frozen;

  useEffect(() => {
    let raf = 0;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");

    const measure = () => {
      raf = requestAnimationFrame(measure);
      if (frozenRef.current) return;
      const container = containerRef.current;
      if (!container) return;
      const el = container.querySelector<HTMLElement>(`[data-rt-block="${CSS.escape(blockId)}"]`);
      if (!el) {
        setRect((r) => (r === null ? r : null));
        return;
      }

      const cr = container.getBoundingClientRect();
      const er = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      const text = (el.textContent || "").trim();

      // Line boxes give the horizontal truth: where the glyphs start and stop
      // on each line, after wrapping and alignment have been applied.
      const range = document.createRange();
      range.selectNodeContents(el);
      const lines = Array.from(range.getClientRects()).filter((r) => r.width > 0 && r.height > 0);
      range.detach?.();

      let left: number, right: number, top: number, bottom: number;
      if (lines.length > 0) {
        left = Math.min(...lines.map((l) => l.left));
        right = Math.max(...lines.map((l) => l.right));
        top = Math.min(...lines.map((l) => l.top));
        bottom = Math.max(...lines.map((l) => l.bottom));
      } else {
        left = er.left;
        right = er.right;
        top = er.top;
        bottom = er.bottom;
      }

      // Trim the line box down to the ink. A line box carries the font's full
      // ascent, descent and leading; the letters rarely fill it.
      if (ctx && text) {
        ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        const m = ctx.measureText(text);
        const ink = (m.actualBoundingBoxAscent ?? 0) + (m.actualBoundingBoxDescent ?? 0);
        const lineBox = lines.length > 0 ? lines[0].height : bottom - top;
        if (ink > 0 && lineBox > ink) {
          const trim = (lineBox - ink) / 2;
          top += trim;
          bottom -= trim;
        }
      }

      const next: InkRect = {
        left: left - cr.left,
        top: top - cr.top,
        width: Math.max(1, right - left),
        height: Math.max(1, bottom - top),
      };
      setRect((prev) =>
        prev &&
        Math.abs(prev.left - next.left) < 0.5 &&
        Math.abs(prev.top - next.top) < 0.5 &&
        Math.abs(prev.width - next.width) < 0.5 &&
        Math.abs(prev.height - next.height) < 0.5
          ? prev
          : next,
      );
    };

    raf = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(raf);
  }, [blockId, containerRef]);

  return rect;
}
