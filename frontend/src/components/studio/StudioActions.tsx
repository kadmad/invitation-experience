import MusicPicker from "./MusicPicker";
import { track } from "@/lib/funnel";

interface Props {
  /** Track the customer picked, if any. */
  musicFile: File | null;
  musicObjectUrl: string | null;
  musicError: string;
  musicDurationSeconds: number | null;
  musicStartSeconds: number;
  videoDurationSeconds: number;
  onMusicFileSelect: (file: File) => void;
  onMusicStartChange: (seconds: number) => void;
  onClearMusic: () => void;

  /** Publishes the current invitation and resolves to its link. */
  onShare: () => Promise<string | null>;
  sharing: boolean;
  /** The venue link, which only some templates ask for. */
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
 * panel. The venue link stays behind "More", and that button only exists for
 * templates that ask for one.
 */
export default function StudioActions(p: Props) {
  /* Publish first, then hand the link to WhatsApp.
   *
   * The window is opened *before* the await and pointed afterwards: a popup
   * opened in a promise callback is no longer part of the user's gesture and
   * gets blocked. */
  const share = async () => {
    track("share_clicked");
    const w = window.open("", "_blank");
    const url = await p.onShare();
    const text = encodeURIComponent(
      `Have a look at our invitation and tell me if it looks right:\n${url ?? window.location.href}`,
    );
    const wa = `https://wa.me/?text=${text}`;
    if (w) w.location.href = wa;
    else window.open(wa, "_blank", "noopener");
  };

  return (
    <div className="w-full">
      {/* One row while there is no song: the picker's empty state is a button
          the same size as the others. Choosing a song swaps it for the full
          waveform card, which is when the extra height is worth it. */}
      <div className={p.musicFile ? "" : "flex flex-wrap items-center justify-center gap-2.5"}>
        <MusicPicker
          file={p.musicFile}
          objectUrl={p.musicObjectUrl}
          durationSeconds={p.musicDurationSeconds}
          startSeconds={p.musicStartSeconds}
          videoDurationSeconds={p.videoDurationSeconds}
          error={p.musicError}
          onPick={p.onMusicFileSelect}
          onStartChange={p.onMusicStartChange}
          onClear={p.onClearMusic}
        />

        <div className={p.musicFile ? "mt-3 flex flex-wrap items-center justify-center gap-2.5" : "contents"}>
          {/* WhatsApp is where these actually get sent, so it is the icon and
              not a generic share sheet. wa.me works on phone and desktop web. */}
          <button
            type="button"
            onClick={share}
            disabled={p.sharing}
            aria-label="Share with family on WhatsApp"
            title="Send it to family and friends before you order"
            /* Icon-only on a phone: with the label it wrapped onto its own
               line, and that second row collided with the pinned order bar. */
            className="inline-flex min-h-11 w-11 items-center justify-center gap-2 rounded-full border border-[#25D366]/35 bg-[#25D366]/10 text-[14px] font-medium text-[#128C4A] transition-all duration-200 hover:bg-[#25D366] hover:text-white hover:shadow-[0_8px_20px_-8px_rgba(37,211,102,0.9)] disabled:opacity-50 sm:w-auto sm:px-4"
          >
            <WhatsAppIcon />
            <span className="hidden sm:inline">{p.sharing ? "Preparing…" : "Share with family"}</span>
          </button>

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
      </div>
    </div>
  );
}

function WhatsAppIcon() {
  return (
    <svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor" aria-hidden="true">
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38a9.9 9.9 0 0 0 4.79 1.22h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2Zm0 18.15h-.01a8.2 8.2 0 0 1-4.19-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.16 8.16 0 0 1-1.26-4.38c0-4.54 3.7-8.23 8.25-8.23a8.2 8.2 0 0 1 8.24 8.24c0 4.54-3.7 8.23-8.24 8.23Zm4.52-6.16c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.13-.16.24-.64.8-.78.97-.15.16-.29.18-.54.06-.25-.13-1.05-.39-1.99-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.01-.38.11-.5.11-.11.25-.29.37-.44.13-.15.17-.25.25-.42.08-.16.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.41-.42-.56-.43h-.48c-.16 0-.43.06-.65.31-.22.25-.86.84-.86 2.05s.88 2.38 1 2.54c.12.17 1.73 2.64 4.19 3.7.58.26 1.04.41 1.4.52.59.19 1.12.16 1.55.1.47-.07 1.47-.6 1.68-1.18.2-.58.2-1.07.15-1.18-.06-.11-.23-.17-.48-.29Z" />
    </svg>
  );
}
