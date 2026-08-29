import type { TextBlock } from "@/types";

export interface BlockRect {
  /** All values are fractions of the composition box (0–1), so they can be
   *  handed straight to CSS percentages and stay correct at any player size. */
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Tag names used inside a block's content, in order of appearance. */
export function blockTags(block: TextBlock): string[] {
  const out: string[] = [];
  const re = /\{([^{}]+)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(block.content)) !== null) out.push(m[1].trim());
  return out;
}

/** True when the block is nothing but a single tag — "{bride_name}" and
 *  nothing else. Those are the blocks the studio lets you type straight over,
 *  because what you type is exactly the block's whole text. */
export function isPureTagBlock(block: TextBlock): boolean {
  return /^\s*\{[^{}]+\}\s*$/.test(block.content);
}

/** The block's text as it currently reads on screen: the customer's override
 *  if there is one, otherwise the designed content with tag values (or the
 *  tag's own name, the same placeholder the renderer uses) substituted in. */
export function resolveBlockText(
  block: TextBlock,
  tagValues: Record<string, string>,
  override?: string,
): string {
  if (override !== undefined) return override;
  return block.content.replace(/\{([^{}]+)\}/g, (_, raw) => {
    const tag = String(raw).trim();
    return tagValues[tag] || tag;
  });
}

/**
 * Where a text block sits inside the composition, as fractions of the frame.
 *
 * Left/top/width mirror AnimatedTextBlock exactly (the alignment shift on
 * `position_x`, `max_width` as the wrapper width). Height is an estimate: the
 * real height depends on how the browser wraps and shapes the glyphs, which
 * isn't knowable without measuring the live DOM inside the Player. Since this
 * only drives a click target and a highlight outline, a proportional estimate
 * padded on both sides is enough — being a few pixels tall in either direction
 * costs nothing, whereas measuring would mean reaching into the composition
 * and coupling the studio to the render contract.
 */
export function blockRect(block: TextBlock, text: string): BlockRect {
  const fontSizeRatio = block.font_size_ratio; // of frame height
  const width = block.max_width; // of frame width
  const left =
    block.text_align === "center"
      ? block.position_x - width / 2
      : block.text_align === "right"
        ? block.position_x - width
        : block.position_x;

  // Rough wrap: average glyph advance is ~0.5em for the display faces used
  // here. `frameAspect`-free because both sides are normalised separately.
  const lines = text.split("\n");
  let rows = 0;
  for (const line of lines) {
    // Characters that fit on one row at this font size and box width. The
    // 0.52 factor is the mean advance width across the bundled Latin and
    // Devanagari faces, measured off the admin editor's own previews.
    const perRow = Math.max(1, Math.floor((width * 1.0) / (fontSizeRatio * 0.52 * (9 / 16))));
    rows += Math.max(1, Math.ceil(line.length / perRow));
  }

  const lineHeight = fontSizeRatio * 1.3;
  const pad = fontSizeRatio * 0.35;
  return {
    left,
    top: block.position_y - pad,
    width,
    height: rows * lineHeight + pad * 2,
  };
}

/** Blocks on screen at `time` (seconds), nearest-first by start time. */
export function blocksAtTime(blocks: TextBlock[], time: number): TextBlock[] {
  return blocks
    .filter((b) => time >= (b.start_time ?? 0) && time <= (b.end_time ?? 0))
    .sort((a, b) => (a.start_time ?? 0) - (b.start_time ?? 0));
}

/**
 * Blocks on screen at `time` AND standing still — past their entry animation,
 * not yet into their exit.
 *
 * This is the set the studio can put a hit target on. `blockRect` returns a
 * block's *settled* position; the entry and exit animations translate, scale
 * and rotate the text away from it (see AnimatedTextBlock), so a target drawn
 * while a line is flying in sits somewhere the words are not. Waiting for the
 * line to land keeps the target on the text — and a moving line is not
 * something anyone can hit accurately anyway.
 *
 * If the two animations swallow the block's whole life, there would be no
 * settled window at all and the line could never be clicked, so in that case
 * the full visible window is used instead.
 */
export function settledBlocksAtTime(blocks: TextBlock[], time: number): TextBlock[] {
  return blocks
    .filter((b) => {
      const start = b.start_time ?? 0;
      const end = b.end_time ?? 0;
      let from = start + (b.anim_in_duration ?? 1);
      let to = end - (b.anim_out_duration ?? 1);
      if (to <= from) {
        from = start;
        to = end;
      }
      return time >= from && time <= to;
    })
    .sort((a, b) => (a.start_time ?? 0) - (b.start_time ?? 0));
}

/** Every block that carries text, in the order it appears in the film. */
export function orderedBlocks(blocks: TextBlock[]): TextBlock[] {
  return [...blocks]
    .filter((b) => b.content && b.content.trim())
    .sort((a, b) => (a.start_time ?? 0) - (b.start_time ?? 0));
}
