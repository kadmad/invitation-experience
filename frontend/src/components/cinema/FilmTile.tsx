import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { API_URL } from "@/api/client";
import { getTemplateVideoSrc } from "@/lib/templateVideo";
import type { Template } from "@/types";

interface Props {
  template: Template;
  /** Index within its rail/grid — drives the staggered reveal only. */
  index?: number;
  /** Tiles in the landing rail are laid out by the parent; the gallery grid
   *  wants them to fill their cell instead. */
  className?: string;
  /** Shows the price line under the title. Off in dense rails. */
  showPrice?: boolean;
}

/**
 * One template, presented as a film still that comes alive.
 *
 * Playback rules are inherited from the invitation-video build and are not
 * cosmetic: `hasPreview` gates the <video> entirely, because when no
 * admin-reviewed preview render exists the token endpoint hands back the raw
 * source upload — an arbitrary-size render input (18 MB+ for a short clip)
 * that must never be autoplayed as a background loop. Those templates stay on
 * their static thumbnail.
 *
 * The video is only fetched once the tile is actually near the viewport, and
 * once revealed it stays revealed — re-hiding it on mouse-out made a rail feel
 * like it was flickering as the pointer crossed it.
 */
export default function FilmTile({ template: t, index = 0, className = "", showPrice = false }: Props) {
  const wrapRef = useRef<HTMLAnchorElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [near, setNear] = useState(false);

  // Only templates within (or just outside) the viewport ask for a token.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: "400px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!near || src) return;
    let cancelled = false;
    getTemplateVideoSrc(t.id)
      .then((v) => {
        // No reviewed preview render: stay on the thumbnail. See above.
        if (cancelled || !v.hasPreview) return;
        setSrc(v.url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [near, src, t.id]);

  const aspect = t.width && t.height ? `${t.width} / ${t.height}` : "9 / 16";

  return (
    <Link
      ref={wrapRef}
      to={`/editor/${t.slug}`}
      className={`group relative block ${className}`}
      style={{ animationDelay: `${Math.min(index, 8) * 70}ms` }}
    >
      <div
        className="relative overflow-hidden border border-cinema-hair bg-cinema-void"
        style={{ aspectRatio: aspect }}
      >
        {t.thumbnail_key && (
          <img
            src={`${API_URL}/templates/${t.slug}/thumbnail`}
            alt={`${t.name} invitation video template`}
            loading={index < 3 ? "eager" : "lazy"}
            className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ${
              revealed ? "opacity-0" : "opacity-100"
            }`}
          />
        )}

        {src && (
          <video
            ref={videoRef}
            src={src}
            muted
            loop
            playsInline
            autoPlay
            preload="metadata"
            onPlaying={() => setRevealed(true)}
            className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ${
              revealed ? "opacity-100" : "opacity-0"
            }`}
          />
        )}

        {/* Frame darkening, heavier at the foot so the caption always reads. */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-transparent" />

        {/* Hairline that lights up on hover — the only hover affordance, in
            place of a shadow or a lift. */}
        <div className="pointer-events-none absolute inset-0 border border-transparent transition-colors duration-500 group-hover:border-ember-400/60" />

        <div className="absolute inset-x-0 bottom-0 p-4">
          <h3 className="cine-display text-[22px] leading-tight text-cinema-bone">{t.name}</h3>
          {showPrice && (
            <p className="cine-label mt-1.5 text-cinema-smoke">
              ₹{((t.price ?? 9900) / 100).toFixed(0)}
              {t.discount_amount_paise ? " · watermark discount" : ""}
            </p>
          )}
        </div>

        <span className="absolute right-3 top-3 cine-label rounded-none border border-white/20 bg-black/50 px-2 py-1 text-[10px] text-cinema-bone opacity-0 backdrop-blur transition-opacity duration-300 group-hover:opacity-100">
          Open studio
        </span>
      </div>
    </Link>
  );
}
