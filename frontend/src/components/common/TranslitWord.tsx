import { useState, useEffect, useRef } from "react";
import type { WordCandidates } from "@/api/transliterate";

export type { WordCandidates };

export default function TranslitWord({
  word,
  selectedIndex,
  onSelect,
}: {
  word: WordCandidates;
  selectedIndex: number;
  onSelect: (index: number) => void;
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
    return <span className="text-ember-300 text-xs font-medium">{current}</span>;
  }

  return (
    <div className="relative inline-block" ref={ref}>
      <button
        onClick={() => setOpen(!open)}
        className="border border-ember-400/40 bg-ember-400/10 px-1.5 py-0.5 text-xs font-medium text-ember-200 transition-colors hover:bg-ember-400/20"
      >
        {current} ▾
      </button>
      {open && (
        <div className="cine-glass absolute z-20 mt-1 min-w-[90px] p-1">
          {word.candidates.map((c, i) => (
            <button
              key={i}
              onClick={() => {
                onSelect(i);
                setOpen(false);
              }}
              className={`block w-full px-2 py-1 text-left text-xs transition-colors ${
                i === selectedIndex
                  ? "bg-ember-400/15 font-semibold text-ember-200"
                  : "text-cinema-bone hover:bg-white/10"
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
