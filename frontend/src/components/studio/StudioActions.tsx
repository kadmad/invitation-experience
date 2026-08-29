import { useRef, type ChangeEvent } from "react";

interface Props {
  /** Track the customer picked, if any. */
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

  /** Link that opens this invitation, with the typed words in it. */
  shareLink: string;
  /** Photos / venue, which only some templates have. */
  hasMoreOptions: boolean;
  moreOpen: boolean;
  onToggleMore: () => void;
}

/**
 * The row under the video: change the music, send it on WhatsApp.
 *
 * Both were previously one step further in, behind a "Music, photos & sharing"
 * toggle. They are the two things a customer actually reaches for while
 * looking at their invitation — swapping the track, and sending it to whoever
 * has to approve it — so they are buttons here rather than tabs inside a
 * panel. Photos and venue stay behind "More", and that button only exists for
 * templates that have either.
 */
export default function StudioActions(p: Props) {
  const fileRef = useRef<HTMLInputElement>(null);

  const waHref = `https://wa.me/?text=${encodeURIComponent(
    `Have a look at our invitation and tell me if it looks right:\n${p.shareLink}`,
  )}`;

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center justify-center gap-2.5">
        <input
          ref={fileRef}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={p.onMusicFileSelect}
        />

        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="btn-brand-outline inline-flex min-h-11 items-center gap-2"
        >
          <MusicIcon />
          {p.musicFile ? "Change music" : "Add your music"}
        </button>

        {/* WhatsApp is where these actually get sent, so it is the icon and not
            a generic share sheet. Opens a normal wa.me link, which works on a
            phone and on desktop web. */}
        <a
          href={waHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Share on WhatsApp"
          title="Share on WhatsApp for approval"
          className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[#25D366]/35 bg-[#25D366]/10 text-[#128C4A] transition-all duration-200 hover:bg-[#25D366] hover:text-white hover:shadow-[0_8px_20px_-8px_rgba(37,211,102,0.9)]"
        >
          <WhatsAppIcon />
        </a>

        {p.hasMoreOptions && (
          <button
            type="button"
            onClick={p.onToggleMore}
            aria-expanded={p.moreOpen}
            className="inv-label flex min-h-11 items-center px-2 hover:text-lumen-ink"
          >
            {p.moreOpen ? "Hide options" : "More"}
          </button>
        )}
      </div>

      {p.musicError && (
        <p className="mt-2 text-center text-[11px] text-rose-500">{p.musicError}</p>
      )}

      {/* The chosen track, and where in it the invitation starts. Inline rather
          than in a panel: once a track is picked, trimming it is the very next
          thing anyone wants to do. */}
      {p.musicFile && (
        <div className="mx-auto mt-3 max-w-xl rounded-2xl border border-lumen-line bg-lumen-surface/80 px-4 py-3 backdrop-blur">
          <div className="flex items-center justify-between gap-3">
            <span className="truncate text-[13px] text-lumen-ink">{p.musicFile.name}</span>
            <button
              type="button"
              onClick={p.onClearMusic}
              className="inv-label shrink-0 text-rose-500 hover:text-rose-600"
            >
              Remove
            </button>
          </div>

          {p.musicDurationSeconds !== null && (
            <>
              {(() => {
                const dur = p.musicDurationSeconds!;
                const valuePct = (Math.min(p.musicStartSeconds, p.musicMaxStartSeconds) / dur) * 100;
                const limitPct = (p.musicMaxStartSeconds / dur) * 100;
                const hasBlockedZone = p.musicMaxStartSeconds < dur;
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
                      max={dur}
                      step={1}
                      value={Math.min(p.musicStartSeconds, p.musicMaxStartSeconds)}
                      onChange={p.onMusicSliderChange}
                      aria-label="Start the track at"
                      className="music-slider w-full"
                      style={{
                        background: `linear-gradient(to right,
                          #F5AE33 0%, #F5AE33 ${valuePct}%,
                          #EADFD1 ${valuePct}%, #EADFD1 ${limitPct}%,
                          #F2DCE0 ${limitPct}%, #F2DCE0 100%)`,
                      }}
                    />
                  </div>
                );
              })()}
              <div className="mt-1 flex items-center justify-between gap-2">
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
    </div>
  );
}

function formatMmSs(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function MusicIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M9 18V5l10-2v13" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="16" cy="16" r="3" />
    </svg>
  );
}

function WhatsAppIcon() {
  return (
    <svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor" aria-hidden="true">
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38a9.9 9.9 0 0 0 4.79 1.22h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2Zm0 18.15h-.01a8.2 8.2 0 0 1-4.19-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.16 8.16 0 0 1-1.26-4.38c0-4.54 3.7-8.23 8.25-8.23a8.2 8.2 0 0 1 8.24 8.24c0 4.54-3.7 8.23-8.24 8.23Zm4.52-6.16c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.13-.16.24-.64.8-.78.97-.15.16-.29.18-.54.06-.25-.13-1.05-.39-1.99-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.01-.38.11-.5.11-.11.25-.29.37-.44.13-.15.17-.25.25-.42.08-.16.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.41-.42-.56-.43h-.48c-.16 0-.43.06-.65.31-.22.25-.86.84-.86 2.05s.88 2.38 1 2.54c.12.17 1.73 2.64 4.19 3.7.58.26 1.04.41 1.4.52.59.19 1.12.16 1.55.1.47-.07 1.47-.6 1.68-1.18.2-.58.2-1.07.15-1.18-.06-.11-.23-.17-.48-.29Z" />
    </svg>
  );
}
