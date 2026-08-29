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
    <div className="flex flex-col items-center gap-1.5">
      <div
        role="radiogroup"
        aria-label="What you can change"
        className="inline-flex rounded-full border border-lumen-line bg-lumen-surface/80 p-0.5 backdrop-blur"
      >
        <button
          type="button"
          role="radio"
          aria-checked={mode === "express"}
          onClick={() => onChange("express")}
          className={`min-h-10 rounded-full px-4 text-[13px] font-medium transition-colors ${
            mode === "express" ? "bg-lumen-ink text-white shadow-sm" : "text-lumen-muted hover:text-lumen-ink"
          }`}
        >
          Just the blanks
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={mode === "advanced"}
          onClick={() => onChange("advanced")}
          className={`min-h-10 rounded-full px-4 text-[13px] font-medium transition-colors ${
            mode === "advanced" ? "bg-lumen-ink text-white shadow-sm" : "text-lumen-muted hover:text-lumen-ink"
          }`}
        >
          Every word
        </button>
      </div>
      <p className="max-w-xs text-center text-[11.5px] leading-snug text-lumen-muted">
        {mode === "express"
          ? tagCount > 0
            ? `Tap the highlighted words to fill them in — the rest of the design stays as it is.`
            : `This design has no blanks to fill. Switch to “Every word” to change its text.`
          : `Every line can be rewritten. The design was set up for its original words, so long replacements may not fit.`}
      </p>
    </div>
  );
}
