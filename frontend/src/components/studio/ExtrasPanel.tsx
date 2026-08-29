import { useState, type ChangeEvent } from "react";
import type { ImageBlock } from "@/types";

interface Props {
  hasLocationTag: boolean;
  locationUrl: string;
  onLocationUrlChange: (v: string) => void;

  imageBlocks: ImageBlock[];
  imageUploads: Record<string, string>;
  onImageUpload: (blockId: string, file: File) => void;
  videoDurationSeconds: number;
}

type Tab = "photos" | "venue";

/**
 * Everything that isn't words on the frame: the customer's own soundtrack,
 * photo slots, the venue map link that goes onto the PDF card, and sharing the
 * preview for approval before paying.
 *
 * These were a stack of always-open sections in the old editor. Here they are
 * tabs, because the rail sits beside the film and every pixel it takes is a
 * pixel off the frame.
 */
export default function ExtrasPanel(p: Props) {
  const tabs: { id: Tab; label: string; hidden?: boolean }[] = [
    // Music and sharing moved out to StudioActions, directly under the video:
    // they are the common actions and were a tab too deep. What is left here
    // is the per-template extras.
    { id: "photos", label: "Photos", hidden: p.imageBlocks.length === 0 },
    { id: "venue", label: "Venue", hidden: !p.hasLocationTag },
  ];
  const visible = tabs.filter((t) => !t.hidden);
  const [tab, setTab] = useState<Tab>("photos");
  const [copied, setCopied] = useState(false);

  return (
    <section className="inv-panel mt-4 sm:mt-6">
      <div className="flex border-b border-lumen-line">
        {visible.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={[
              "inv-label flex-1 border-b-2 px-2 py-3 transition-colors",
              tab === t.id
                ? "border-aurora-400 text-lumen-ink"
                : "border-transparent hover:text-lumen-ink",
            ].join(" ")}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="p-4 sm:p-5">
        {tab === "photos" && (
          <div className="space-y-4">
            {p.imageBlocks.map((block) => (
              <div key={block.id}>
                <p className="inv-label mb-1.5">{block.label}</p>
                {p.imageUploads[block.id] ? (
                  <div className="relative">
                    <img
                      src={p.imageUploads[block.id]}
                      alt={block.label}
                      className="h-28 w-full border border-lumen-line object-cover"
                    />
                    <label className="absolute bottom-2 right-2 cursor-pointer rounded-full border border-white/70 bg-white/90 px-3 py-1 text-[10px] font-semibold tracking-[0.01em] text-lumen-ink shadow-sm backdrop-blur">
                      Replace
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) p.onImageUpload(block.id, file);
                        }}
                      />
                    </label>
                  </div>
                ) : (
                  <label className="flex cursor-pointer items-center justify-center border border-dashed border-lumen-line px-4 py-6 text-xs text-lumen-muted transition-colors hover:border-aurora-400/60">
                    Upload {block.label}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) p.onImageUpload(block.id, file);
                      }}
                    />
                  </label>
                )}
              </div>
            ))}
          </div>
        )}

        {tab === "venue" && (
          <div>
            <p className="inv-label mb-2">Google Maps link</p>
            <input
              type="url"
              placeholder="Paste your venue's map link"
              value={p.locationUrl}
              onChange={(e) => p.onLocationUrlChange(e.target.value)}
              className="input-field"
            />
            <p className="mt-2 text-[11px] leading-relaxed text-lumen-muted">
              Optional. Open Google Maps, find the venue, tap Share, and paste the link — it becomes
              the map on your printed card.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

function formatMmSs(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
