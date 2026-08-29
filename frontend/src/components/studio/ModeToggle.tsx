interface Props {
  mode: "express" | "advanced";
  onChange: (mode: "express" | "advanced") => void;
  /** How many words the design leaves fillable — nothing to say in express
   *  mode if the answer is none. */
  tagCount: number;
}

/**
 * Which parts of the invitation the customer is allowed to change.
 *
 * Express is the default and the one almost everyone wants: the designed words
 * stay as the designer set them, and only the blanks — the names, the date, the
 * venue — can be typed into. Advanced hands over the whole line, which is
 * occasionally what someone needs and is the fastest way to make a beautiful
 * template look wrong, so it is a deliberate switch rather than the default.
 *
 * Sized for a thumb and legible at 390px: the two options are a single segmented
 * control rather than a switch with a label, because a switch does not say what
 * the other position does.
 */
export default function ModeToggle({ mode, onChange, tagCount }: Props) {
  return (
    <div className="flex flex-col items-center gap-1">
      <div
        role="radiogroup"
        aria-label="What you can change"
        /* Dark and translucent: it sits on the video rather than under it, so
           it has to stay legible over whatever artwork is behind it. */
        className="inline-flex rounded-full border border-white/15 bg-black/55 p-0.5 shadow-lg backdrop-blur-md"
      >
        <button
          type="button"
          role="radio"
          aria-checked={mode === "express"}
          onClick={() => onChange("express")}
          className={`min-h-8 rounded-full px-3 text-[11.5px] font-medium transition-colors ${
            mode === "express" ? "bg-white text-lumen-ink shadow-sm" : "text-white/70 hover:text-white"
          }`}
        >
          Blanks only
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={mode === "advanced"}
          onClick={() => onChange("advanced")}
          className={`min-h-8 rounded-full px-3 text-[11.5px] font-medium transition-colors ${
            mode === "advanced" ? "bg-white text-lumen-ink shadow-sm" : "text-white/70 hover:text-white"
          }`}
        >
          Every word
        </button>
      </div>
      {/* One line, because the control is on the artwork and anything longer
          starts covering the invitation it is describing. */}
      <p className="rounded-full bg-black/45 px-2.5 py-0.5 text-center text-[10.5px] leading-snug text-white/85 backdrop-blur-sm">
        {mode === "express"
          ? tagCount > 0
            ? "Fill the names and dates — the design stays put"
            : "This design has no blanks — switch to Every word"
          : "Rewrite any line, including the designed words"}
      </p>
    </div>
  );
}
