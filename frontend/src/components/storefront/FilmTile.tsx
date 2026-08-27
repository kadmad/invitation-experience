import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { API_URL } from "@/api/client";
import { getTemplateVideoSrc } from "@/lib/templateVideo";
import type { Template } from "@/types";

interface Props {
  template: Template;
  /** Index within its rail/grid — drives the staggered reveal only. */
  index?: number;
  className?: string;
  /** Shows the price line under the title. Off in dense rails. */
  showPrice?: boolean;
}

/**
 * One invitation, presented the way a card sits on paper: the film inside a
 * thin gold frame, its name set in the display face beneath it.
 *
 * Playback rules are inherited from the invitation-video build and are not
 * cosmetic: `hasPreview` gates the <video> entirely, because when no
 * admin-reviewed preview render exists the token endpoint hands back the raw
 * source upload — an arbitrary-size render input (18 MB+ for a short clip)
 * that must never autoplay as a background loop. Those templates stay on their
 * static thumbnail.
 *
 * The video is only fetched once the tile is near the viewport, and once
 * revealed it stays revealed — re-hiding it on mouse-out made a rail feel like
 * it was flickering as the pointer crossed it.
 */
export default function FilmTile({ template: t, index = 0, className = "", showPrice = false }: Props) {
  const wrapRef = useRef<HTMLAnchorElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [near, setNear] = useState(false);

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
      className={`group block ${className}`}
      style={{ animationDelay: `${Math.min(index, 8) * 70}ms` }}
    >
      <div className="overflow-hidden rounded-2xl bg-ivory-surface p-2 shadow-[0_1px_3px_rgba(42,36,32,0.06)] ring-1 ring-ivory-line transition-all duration-300 group-hover:shadow-[0_14px_36px_-16px_rgba(42,36,32,0.28)] group-hover:ring-gold-300">
        <div
          className="relative overflow-hidden rounded-xl bg-ivory-veil"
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

          <span className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center pb-3 opacity-0 transition-opacity duration-300 group-hover:opacity-100">
            <span className="rounded-full bg-white/90 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-micro text-ivory-ink shadow-sm backdrop-blur">
              Personalise
            </span>
          </span>
        </div>

        <div className="px-2 pb-1 pt-3 text-center">
          <h3 className="inv-display text-[21px] leading-tight">{t.name}</h3>
          {showPrice && (
            <p className="mt-1 text-[11px] uppercase tracking-micro text-ivory-muted">
              ₹{((t.price ?? 9900) / 100).toFixed(0)}
              {t.discount_amount_paise ? " · offer inside" : ""}
            </p>
          )}
        </div>
      </div>
    </Link>
  );
}
