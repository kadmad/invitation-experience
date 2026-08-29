import { useState, useEffect, useRef } from "react";
import type { WordCandidates } from "@/api/transliterate";

export type { WordCandidates };

export default function TranslitWord({
  word,
  selectedIndex,
  onSelect,
  placement = "down",
}: {
  word: WordCandidates;
  selectedIndex: number;
  onSelect: (index: number) => void;
  /** Which way the list opens. "up" is for chips that already sit at the foot
   *  of their container, where opening downwards puts the list underneath
   *  whatever is below them. Defaults to "down" so the admin panel, the other
   *  caller, is unchanged. */
  placement?: "down" | "up";
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const current = word.candidates[selectedIndex] ?? word.candidates[0] ?? word.word;

  // Close dropdown on outside click
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  if (word.candidates.length <= 1) {
    return <span className="text-xs font-medium text-lumen-ink">{current}</span>;
  }

  return (
    <div className="relative inline-block" ref={ref}>
      <button
        onClick={() => setOpen(!open)}
        className="rounded-full border border-aurora-300 bg-aurora-50 px-2 py-0.5 text-xs font-medium text-aurora-700 transition-colors hover:bg-aurora-100"
      >
        {current} ▾
      </button>
      {open && (
        <div
          className={`absolute z-50 min-w-[96px] rounded-lg border border-lumen-line bg-lumen-surface p-1 shadow-lg ${
            placement === "up" ? "bottom-full mb-1" : "mt-1"
          }`}
        >
          {word.candidates.map((c, i) => (
            <button
              key={i}
              onClick={() => {
                onSelect(i);
                setOpen(false);
              }}
              className={`block w-full px-2 py-1 text-left text-xs transition-colors ${
                i === selectedIndex
                  ? "rounded bg-aurora-50 font-semibold text-aurora-700"
                  : "rounded text-lumen-ink hover:bg-lumen-veil"
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
