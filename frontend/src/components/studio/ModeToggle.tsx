interface Props {
  mode: "express" | "advanced";
  onChange: (mode: "express" | "advanced") => void;
  /** How many words the design leaves fillable. Kept so a design with no
   *  blanks can be handled here later; the labels no longer mention it. */
  tagCount?: number;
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
 * The two options are a single segmented control rather than a switch with a
 * label, because a switch does not say what the other position does — the pair
 * of labels is the whole explanation, and it sits on the artwork, so there is
 * no room for a second line of prose.
 */
export default function ModeToggle({ mode, onChange }: Props) {
  return (
    <>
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
    </>
  );
}
