import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { listTemplates } from "@/api/templates";
import { API_URL } from "@/api/client";
import { listCategories } from "@/api/categories";
import { getTemplateVideoSrc } from "@/lib/templateVideo";
import { useSeo } from "@/lib/seo";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import FilmTile from "@/components/storefront/FilmTile";
import type { Category, Template } from "@/types";
import { track } from "@/lib/funnel";

/** Landing FAQ. Kept next to the JSX that renders it so the visible copy and
 *  the FAQPage structured data can never drift apart — mismatched answers are
 *  a structured-data penalty, not a cosmetic bug. */
const FAQS = [
  {
    q: "How long does it take to get my video?",
    a: "Most invitations are delivered within minutes of payment. You get a link on WhatsApp the moment the render finishes, and it also waits for you under Orders.",
  },
  {
    q: "Can I write in Hindi or Gujarati?",
    a: "Yes. Type the names the way they sound in English and they are converted to Hindi or Gujarati as you type. Every word offers alternatives, so you can pick the exact spelling you want.",
  },
  {
    q: "What do I actually receive?",
    a: "A full-HD MP4 you can send on WhatsApp or post anywhere, plus a matching PDF card for printing when the template includes one.",
  },
  {
    q: "Can I see it before I pay?",
    a: "You see your real invitation with your real words in it, before any payment. You can also share that preview with family for approval — only the video is shared, never your account.",
  },
  {
    q: "Can I change something after ordering?",
    a: "Yes, until the render is picked up. Open the order and edit the words; anything already rendered can be re-rendered by our team.",
  },
];

const STEPS = [
  {
    n: "01",
    title: "Choose a design",
    body: "Every design in the gallery is a finished video invitation, made by designers. Choose the one that suits your occasion.",
  },
  {
    n: "02",
    title: "Add your details",
    body: "No forms. Tap any words on the video itself and type over them — your invitation updates as you type, in English, Hindi or Gujarati.",
  },
  {
    n: "03",
    title: "Share it",
    body: "Pay once and the full-quality video lands on your phone in minutes, ready for WhatsApp, with a printable card to match.",
  },
];

export default function LandingPage() {
  useEffect(() => {
    track("landing_view");
  }, []);

  const [templates, setTemplates] = useState<Template[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);

  useEffect(() => {
    listTemplates().then(setTemplates).catch(() => setTemplates([]));
    listCategories().then(setCategories).catch(() => setCategories([]));
  }, []);

  useSeo({
    title: `${SITE_NAME} — Video invitations you customise on the video itself`,
    description:
      "Choose a video invitation design, tap the words on the video and type your own names, date and venue in English, Hindi or Gujarati. Full-HD video and a printable card in minutes.",
    path: "/",
    jsonLd: {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "FAQPage",
          mainEntity: FAQS.map((f) => ({
            "@type": "Question",
            name: f.q,
            acceptedAnswer: { "@type": "Answer", text: f.a },
          })),
        },
        {
          "@type": "WebSite",
          name: SITE_NAME,
          url: SITE_URL,
        },
      ],
    },
  });

  const featured = useMemo(() => templates[0] ?? null, [templates]);

  return (
    <>
      <Hero featured={featured} />

      {/* ── Popular designs ───────────────────────────────────────────────
          A horizontal rail rather than a grid: the landing page is a taste of
          the gallery, not the gallery itself. */}
      <section className="border-t border-lumen-line py-16 sm:py-20">
        <div className="mx-auto flex max-w-[1600px] items-end justify-between px-5 sm:px-8">
          <div>
            <p className="inv-label">Popular designs</p>
            <h2 className="inv-display mt-3 text-[clamp(1.75rem,5vw,2.75rem)] text-lumen-ink">
              Invitations for every occasion
            </h2>
          </div>
          <Link to="/templates" className="inv-label hidden shrink-0 pb-3 hover:text-lumen-ink sm:block">
            View all designs →
          </Link>
        </div>

        <div className="mt-10 flex gap-4 overflow-x-auto px-5 pb-4 sm:px-8 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {templates.length === 0
            ? Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="skeleton h-[420px] w-[236px] shrink-0" />
              ))
            : templates.slice(0, 10).map((t, i) => (
                <FilmTile key={t.id} template={t} index={i} className="w-[236px] shrink-0 sm:w-[280px]" />
              ))}
        </div>

        <div className="mx-auto mt-8 max-w-[1600px] px-5 sm:hidden sm:px-8">
          <Link to="/templates" className="btn-brand-outline inline-block">
            View all designs
          </Link>
        </div>
      </section>

      {/* ── How it plays ─────────────────────────────────────────────────── */}
      <section className="border-t border-lumen-line py-16 sm:py-20">
        <div className="mx-auto max-w-[1600px] px-5 sm:px-8">
          <p className="inv-label">How it works</p>
          <div className="mt-10 grid gap-px border border-lumen-line bg-lumen-line sm:grid-cols-3">
            {STEPS.map((s) => (
              <div key={s.n} className="bg-lumen-surface p-8 sm:p-10">
                <span className="inv-display text-[40px] leading-none text-aurora-300">{s.n}</span>
                <h3 className="inv-display mt-5 text-[22px] text-lumen-ink">{s.title}</h3>
                <p className="mt-3 text-sm leading-relaxed text-lumen-muted">{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Occasions ────────────────────────────────────────────────────── */}
      {categories.length > 0 && (
        <section className="border-t border-lumen-line py-16 sm:py-20">
          <div className="mx-auto max-w-[1600px] px-5 sm:px-8">
            <p className="inv-label">Occasions</p>
            <ul className="mt-8">
              {categories.map((c) => (
                <li key={c.id}>
                  <Link
                    to={`/templates?category=${c.slug}`}
                    className="group flex items-baseline justify-between gap-6 border-b border-lumen-line py-6 transition-colors hover:border-aurora-400/50"
                  >
                    <span className="inv-display text-[22px] text-lumen-ink transition-colors group-hover:text-aurora-600 sm:text-[28px]">
                      {c.name}
                    </span>
                    <span className="inv-label shrink-0 transition-colors group-hover:text-aurora-600">View →</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* ── What you get ─────────────────────────────────────────────────── */}
      <section className="border-t border-lumen-line py-16 sm:py-20">
        <div className="mx-auto grid max-w-[1600px] gap-10 px-5 sm:px-8 lg:grid-cols-2">
          <h2 className="inv-display text-[clamp(1.75rem,5vw,3rem)] leading-[1.05] text-lumen-ink">
            One price.
            <br />
            Everything included.
          </h2>
          <ul className="space-y-px self-end">
            {[
              ["Full-HD MP4", "1080p, ready for WhatsApp, Instagram or a projector at the venue."],
              ["Printable card", "A matching PDF card is generated alongside the video where the design has one."],
              ["Three scripts", "English, Hindi and Gujarati, with per-word control over the spelling."],
              ["Your own music", "Swap in a track from your phone and choose the second it starts from."],
            ].map(([title, body]) => (
              <li key={title} className="border-b border-lumen-line py-5">
                <p className="text-[15px] font-medium text-lumen-ink">{title}</p>
                <p className="mt-1.5 text-sm leading-relaxed text-lumen-muted">{body}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ── FAQ ──────────────────────────────────────────────────────────── */}
      <section className="border-t border-lumen-line py-16 sm:py-20">
        <div className="mx-auto max-w-[900px] px-5 sm:px-8">
          <p className="inv-label">Questions</p>
          <div className="mt-8">
            {FAQS.map((faq) => (
              <details key={faq.q} className="group border-b border-lumen-line py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-6">
                  <h3 className="text-[17px] text-lumen-ink">{faq.q}</h3>
                  <span className="shrink-0 text-lumen-muted transition-transform duration-300 group-open:rotate-45">
                    +
                  </span>
                </summary>
                <p className="mt-4 max-w-2xl text-sm leading-relaxed text-lumen-muted">{faq.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}

/** The opening spread: type on the left, the featured film playing inside a
 *  card that floats on the right — the product in one image. The card drifts a
 *  few pixels and carries a gradient halo, so the first thing on the page is
 *  already moving. The film is only ever the
 *  reviewed preview render, never the raw source upload (see FilmTile). */
function Hero({ featured }: { featured: Template | null }) {
  const [src, setSrc] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!featured) return;
    let cancelled = false;
    getTemplateVideoSrc(featured.id)
      .then((v) => {
        if (!cancelled && v.hasPreview) setSrc(v.url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [featured]);

  return (
    <section className="relative overflow-hidden">
      {/* A brighter core inside the page's drifting field, sat right behind
          the card so it reads as lit from under the film. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute right-[-8%] top-[-12%] h-[56vw] w-[56vw] animate-drift-alt rounded-full opacity-70 blur-3xl"
        style={{ background: "radial-gradient(circle, rgba(255,178,56,0.30) 0%, rgba(238,61,130,0.16) 45%, rgba(251,250,253,0) 72%)" }}
      />

      {/* On a phone the grid is one column and the card is pulled up between
          the headline and the supporting copy (order-2 below): the film is
          what is being sold, and it should not sit a full screen down. On lg
          the two columns return and source order is restored. */}
      <div className="relative mx-auto grid max-w-[1400px] items-center gap-7 px-5 pb-14 pt-8 sm:px-8 sm:gap-10 sm:pt-16 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16 lg:pb-24 lg:pt-24">
        <div className="contents lg:block">
          <p className="inv-label order-0 animate-curtain-up lg:order-none">Invitations for every celebration</p>

          <h1 className="inv-display order-1 mt-4 text-[clamp(2.1rem,9vw,5.5rem)] sm:mt-5 lg:order-none">
            <span className="block animate-curtain-up" style={{ animationDelay: "80ms" }}>
              Your names,
            </span>
            <span
              /* No italic: Marcellus ships only a roman, so `italic` here was
                 a browser-synthesised skew — the one thing on the page that
                 did not look drawn. The gradient carries the emphasis. */
              className="inv-gradient-text block animate-curtain-up"
              style={{ animationDelay: "160ms" }}
            >
              on an invitation worth sharing.
            </span>
          </h1>

          <p
            className="order-3 mt-6 max-w-xl animate-curtain-up text-[15px] leading-relaxed text-lumen-muted sm:text-base lg:order-none"
            style={{ animationDelay: "240ms" }}
          >
            Choose a designed invitation, then tap the words on the video and type your own —
            in English, Hindi or Gujarati. It updates as you type, so what you see is exactly
            what arrives.
          </p>

          <div
            className="order-4 mt-7 flex animate-curtain-up flex-wrap items-center gap-3 sm:mt-9 lg:order-none"
            style={{ animationDelay: "320ms" }}
          >
            <Link to="/templates" className="btn-aurora">
              See all designs
            </Link>
            {featured && (
              <Link to={`/editor/${featured.slug}`} className="btn-brand-outline">
                Try {featured.name}
              </Link>
            )}
          </div>

          <div
            className="order-5 mt-8 flex animate-curtain-up flex-wrap items-center gap-x-6 gap-y-2 text-[11px] tracking-[0.01em] text-lumen-muted sm:mt-10 sm:gap-x-8 lg:order-none"
            style={{ animationDelay: "400ms" }}
          >
            <span>Full-HD video</span>
            <span>Printable card</span>
            <span>Delivered in minutes</span>
          </div>
        </div>

        {/* The card itself. */}
        <div className="order-2 animate-curtain-up lg:order-none" style={{ animationDelay: "200ms" }}>
          <div className="relative mx-auto w-full max-w-[260px] animate-float sm:max-w-[320px] lg:max-w-[360px] rounded-[26px] bg-lumen-surface/85 p-3 shadow-[0_40px_90px_-40px_rgba(108,92,231,0.75)] ring-1 ring-white/70 backdrop-blur-xl">
            <div
              className="relative overflow-hidden rounded-2xl bg-lumen-veil"
              style={{ aspectRatio: featured ? `${featured.width} / ${featured.height}` : "9 / 16" }}
            >
              {featured?.thumbnail_key && (
                <img
                  src={`${API_URL}/templates/${featured.slug}/thumbnail`}
                  alt={`${featured.name} invitation`}
                  className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ${
                    playing ? "opacity-0" : "opacity-100"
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
                  onPlaying={() => setPlaying(true)}
                  className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ${
                    playing ? "opacity-100" : "opacity-0"
                  }`}
                />
              )}
            </div>
            {featured && (
              <p className="py-3 text-center text-[11px] tracking-[0.01em] text-lumen-muted">
                {featured.name}
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
