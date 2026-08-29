import { useState } from "react";
import { API_URL } from "@/api/client";
import type { Template } from "@/types";

interface Props {
  templates: Template[];
  currentId: string;
  onPick: (template: Template) => void;
}

/**
 * The other films, along the foot of the studio.
 *
 * Switching carries everything typed so far into the next film (see
 * StudioPage.switchTemplate, which stashes the values as a prefill before
 * navigating), so the same invitation can be auditioned in several designs
 * without retyping — which is the whole reason the strip lives inside the
 * studio rather than back on the gallery page.
 */
export default function Filmstrip({ templates, currentId, onPick }: Props) {
  const [open, setOpen] = useState(true);
  const others = templates.filter((t) => t.id !== currentId);
  if (others.length === 0) return null;

  return (
    <section className="mt-8 border-t border-lumen-line pt-5 sm:mt-12 sm:pt-6">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="inv-label text-lumen-ink">Try these details in another design</h2>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inv-label -mr-2 flex min-h-11 min-w-11 items-center justify-center hover:text-lumen-ink"
        >
          {open ? "Hide" : "Show"}
        </button>
      </div>

      {open && (
        <div className="flex gap-3 overflow-x-auto pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {others.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onPick(t)}
              className="group relative w-[104px] shrink-0 overflow-hidden rounded-xl border border-lumen-line transition-colors hover:border-aurora-400 sm:w-[128px]"
              style={{ aspectRatio: `${t.width} / ${t.height}` }}
              title={t.name}
            >
              {t.thumbnail_key ? (
                <img
                  src={`${API_URL}/templates/${t.slug}/thumbnail`}
                  alt={t.name}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              ) : (
                <span className="flex h-full items-center justify-center px-2 text-center text-[11px] text-lumen-muted">
                  {t.name}
                </span>
              )}
              <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/90 to-transparent px-2 py-1.5 text-left text-[11px] text-white">
                {t.name}
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
