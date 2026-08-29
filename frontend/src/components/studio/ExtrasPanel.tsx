import { useState, type ChangeEvent } from "react";
import type { ImageBlock } from "@/types";

interface Props {
  hasLocationTag: boolean;
  locationUrl: string;
  onLocationUrlChange: (v: string) => void;

  imageBlocks: ImageBlock[];
  imageUploads: Record<string, string>;
  onImageUpload: (blockId: string, file: File) => void;

  musicFile: File | null;
  musicError: string;
  musicDurationSeconds: number | null;
  musicStartSeconds: number;
  musicMaxStartSeconds: number;
  musicLimitHit: boolean;
  videoDurationSeconds: number;
  onMusicFileSelect: (e: ChangeEvent<HTMLInputElement>) => void;
  onMusicSliderChange: (e: ChangeEvent<HTMLInputElement>) => void;
  onClearMusic: () => void;

  previewLink: string;
}

type Tab = "music" | "photos" | "venue" | "share";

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
  const [tab, setTab] = useState<Tab>("music");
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
        {tab === "music" && (
          <>
            {!p.musicFile ? (
              <label className="flex cursor-pointer flex-col items-center justify-center border border-dashed border-lumen-line px-4 py-8 text-center transition-colors hover:border-aurora-400/60">
                <span className="text-sm text-lumen-ink">Use your own track</span>
                <span className="mt-1 text-xs text-lumen-muted">
                  Replaces the invitation's audio. Must be at least {formatMmSs(p.videoDurationSeconds)} long.
                </span>
                <input type="file" accept="audio/*" className="hidden" onChange={p.onMusicFileSelect} />
              </label>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm text-lumen-ink">{p.musicFile.name}</span>
                  <button
                    type="button"
                    onClick={p.onClearMusic}
                    className="inv-label shrink-0 text-rose-400 hover:text-rose-300"
                  >
                    Remove
                  </button>
                </div>

                {p.musicDurationSeconds !== null && (
                  <>
                    {(() => {
                      const valuePct =
                        (Math.min(p.musicStartSeconds, p.musicMaxStartSeconds) / p.musicDurationSeconds!) * 100;
                      const limitPct = (p.musicMaxStartSeconds / p.musicDurationSeconds!) * 100;
                      const hasBlockedZone = p.musicMaxStartSeconds < p.musicDurationSeconds!;
                      return (
                        <div className="relative pt-3">
                          {hasBlockedZone && (
                            <div
                              className="pointer-events-none absolute top-0 flex flex-col items-center"
                              style={{ left: `${limitPct}%`, transform: "translateX(-50%)" }}
                              title="The track can't start any later — it would run out before the invitation ends"
                            >
                              <div className="h-2 w-px bg-rose-400" />
                            </div>
                          )}
                          <input
                            type="range"
                            min={0}
                            max={p.musicDurationSeconds!}
                            step={1}
                            value={Math.min(p.musicStartSeconds, p.musicMaxStartSeconds)}
                            onChange={p.onMusicSliderChange}
                            className="music-slider w-full"
                            style={{
                              background: `linear-gradient(to right,
                                #E9A63C 0%, #E9A63C ${valuePct}%,
                                #22222B ${valuePct}%, #22222B ${limitPct}%,
                                #7f1d3a ${limitPct}%, #7f1d3a 100%)`,
                            }}
                          />
                        </div>
                      );
                    })()}
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] text-lumen-muted">
                        Plays {formatMmSs(p.musicStartSeconds)} –{" "}
                        {formatMmSs(p.musicStartSeconds + p.videoDurationSeconds)} of{" "}
                        {formatMmSs(p.musicDurationSeconds!)}
                      </p>
                      {p.musicLimitHit && (
                        <p className="text-[11px] font-medium text-aurora-600">Limit reached</p>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
            {p.musicError && <p className="mt-2 text-[11px] text-rose-400">{p.musicError}</p>}
          </>
        )}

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
                    <label className="absolute bottom-2 right-2 cursor-pointer rounded-full border border-white/70 bg-white/90 px-3 py-1 text-[10px] font-semibold uppercase tracking-micro text-lumen-ink shadow-sm backdrop-blur">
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

        {tab === "share" && (
          <div>
            <p className="text-sm leading-relaxed text-lumen-muted">
              Send it to family before you pay. Only the video is shared — none of your account
              details go with it.
            </p>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(
                `Please have a look at our invitation and tell me if it looks right:\n${p.previewLink}`,
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-brand-outline mt-4 block text-center"
            >
              Send on WhatsApp
            </a>
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(p.previewLink);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
              className="inv-label mt-3 w-full py-2 text-center hover:text-lumen-ink"
            >
              {copied ? "Link copied" : "Copy link"}
            </button>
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
