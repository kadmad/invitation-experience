interface Props {
  hasLocationTag: boolean;
  locationUrl: string;
  onLocationUrlChange: (v: string) => void;
}

/**
 * Everything that isn't words on the frame — which is now just the venue map
 * link that goes onto the PDF card.
 *
 * This was a tab strip (music, photos, venue, share). Music and sharing moved
 * out to StudioActions, directly under the video: they are the common actions
 * and were a tab too deep. Photo slots are gone with the image-block feature —
 * nothing in the worker reads image_blocks, so an uploaded photo never reached
 * the rendered MP4. With one section left there is nothing to switch between,
 * so the strip went too and the panel is just that section.
 */
export default function ExtrasPanel(p: Props) {
  if (!p.hasLocationTag) return null;

  return (
    <section className="inv-panel mt-4 sm:mt-6">
      <div className="p-4 sm:p-5">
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
    </section>
  );
}
