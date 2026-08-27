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

/** Landing FAQ. Kept next to the JSX that renders it so the visible copy and
 *  the FAQPage structured data can never drift apart — mismatched answers are
 *  a structured-data penalty, not a cosmetic bug. */
const FAQS = [
  {
    q: "How long does it take to get my video?",
    a: "Most films are delivered within minutes of payment. You get a link on WhatsApp the moment the render finishes, and it also waits for you under Orders.",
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
    a: "The studio plays your real film with your real words in it, before any payment. You can also share that preview with family for approval — only the video is shared, never your account.",
  },
  {
    q: "Can I change something after ordering?",
    a: "Yes, until the render is picked up. Open the order and edit the words; anything already rendered can be re-rendered by our team.",
  },
];

const STEPS = [
  {
    n: "01",
    title: "Pick the film",
    body: "Every template in the gallery is a finished film, made by designers. Choose the one that feels like your day.",
  },
  {
    n: "02",
    title: "Type on the frame",
    body: "No forms. Click any words on the video itself and type over them — the film updates as you type, in English, Hindi or Gujarati.",
  },
  {
    n: "03",
    title: "Take it home",
    body: "Pay once and the full-quality film lands on your phone in minutes, with a printable card to match.",
  },
];

export default function LandingPage() {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);

  useEffect(() => {
    listTemplates().then(setTemplates).catch(() => setTemplates([]));
    listCategories().then(setCategories).catch(() => setCategories([]));
  }, []);

  useSeo({
    title: `${SITE_NAME} — Video invitations you edit on the film itself`,
    description:
      "Choose a designed invitation film, click the words on the video and type your own names, date and venue in English, Hindi or Gujarati. Full-HD video and a printable card in minutes.",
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

      {/* ── Now showing ───────────────────────────────────────────────────
          A horizontal rail rather than a grid: the landing page is a trailer
          for the gallery, not the gallery itself. */}
      <section className="border-t border-ivory-line py-16 sm:py-20">
        <div className="mx-auto flex max-w-[1600px] items-end justify-between px-5 sm:px-8">
          <div>
            <p className="inv-label">Now showing</p>
            <h2 className="inv-display mt-3 text-[40px] text-ivory-ink sm:text-[56px]">
              Films for every occasion
            </h2>
          </div>
          <Link to="/templates" className="inv-label hidden shrink-0 pb-3 hover:text-ivory-ink sm:block">
            All films →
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
            All films
          </Link>
        </div>
      </section>

      {/* ── How it plays ─────────────────────────────────────────────────── */}
      <section className="border-t border-ivory-line py-16 sm:py-20">
        <div className="mx-auto max-w-[1600px] px-5 sm:px-8">
          <p className="inv-label">How it plays</p>
          <div className="mt-10 grid gap-px border border-ivory-line bg-ivory-line sm:grid-cols-3">
            {STEPS.map((s) => (
              <div key={s.n} className="bg-ivory-surface p-8 sm:p-10">
                <span className="inv-display text-[56px] leading-none text-gold-300">{s.n}</span>
                <h3 className="inv-display mt-6 text-[28px] text-ivory-ink">{s.title}</h3>
                <p className="mt-3 text-sm leading-relaxed text-ivory-muted">{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Occasions ────────────────────────────────────────────────────── */}
      {categories.length > 0 && (
        <section className="border-t border-ivory-line py-16 sm:py-20">
          <div className="mx-auto max-w-[1600px] px-5 sm:px-8">
            <p className="inv-label">Occasions</p>
            <ul className="mt-8">
              {categories.map((c) => (
                <li key={c.id}>
                  <Link
                    to={`/templates?category=${c.slug}`}
                    className="group flex items-baseline justify-between gap-6 border-b border-ivory-line py-6 transition-colors hover:border-gold-400/50"
                  >
                    <span className="inv-display text-[32px] text-ivory-ink transition-colors group-hover:text-gold-600 sm:text-[44px]">
                      {c.name}
                    </span>
                    <span className="inv-label shrink-0 transition-colors group-hover:text-gold-600">View →</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* ── What you get ─────────────────────────────────────────────────── */}
      <section className="border-t border-ivory-line py-16 sm:py-20">
        <div className="mx-auto grid max-w-[1600px] gap-10 px-5 sm:px-8 lg:grid-cols-2">
          <h2 className="inv-display text-[40px] leading-[0.95] text-ivory-ink sm:text-[64px]">
            One price.
            <br />
            The whole reel.
          </h2>
          <ul className="space-y-px self-end">
            {[
              ["Full-HD MP4", "1080p, ready for WhatsApp, Instagram or a projector at the venue."],
              ["Printable card", "A matching PDF card is generated alongside the film where the template has one."],
              ["Three scripts", "English, Hindi and Gujarati, with per-word control over the spelling."],
              ["Your own music", "Swap in a track from your phone and choose the second it starts from."],
            ].map(([title, body]) => (
              <li key={title} className="border-b border-ivory-line py-5">
                <p className="text-[15px] font-medium text-ivory-ink">{title}</p>
                <p className="mt-1.5 text-sm leading-relaxed text-ivory-muted">{body}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ── FAQ ──────────────────────────────────────────────────────────── */}
      <section className="border-t border-ivory-line py-16 sm:py-20">
        <div className="mx-auto max-w-[900px] px-5 sm:px-8">
          <p className="inv-label">Questions</p>
          <div className="mt-8">
            {FAQS.map((faq) => (
              <details key={faq.q} className="group border-b border-ivory-line py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-6">
                  <h3 className="text-[17px] text-ivory-ink">{faq.q}</h3>
                  <span className="shrink-0 text-ivory-muted transition-transform duration-300 group-open:rotate-45">
                    +
                  </span>
                </summary>
                <p className="mt-4 max-w-2xl text-sm leading-relaxed text-ivory-muted">{faq.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}

/** The opening spread: type set on cream on the left, the featured film
 *  playing inside a gold-framed card on the right — a card lying on paper,
 *  which is the whole product in one image. The film is only ever the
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
      {/* Warm bloom behind the card, so the cream page has some depth without
          resorting to a border or a box. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute right-[-10%] top-[-10%] h-[60vw] w-[60vw] rounded-full opacity-60 blur-3xl"
        style={{ background: "radial-gradient(circle, rgba(237,212,156,0.55) 0%, rgba(251,247,240,0) 70%)" }}
      />

      <div className="relative mx-auto grid max-w-[1400px] items-center gap-12 px-5 pb-16 pt-24 sm:px-8 sm:pt-28 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16 lg:pb-24">
        <div>
          <p className="inv-label animate-curtain-up">Invitations for every celebration</p>

          <h1 className="inv-display mt-5 text-[clamp(2.8rem,7vw,5.5rem)]">
            <span className="block animate-curtain-up" style={{ animationDelay: "80ms" }}>
              Your names,
            </span>
            <span
              className="block animate-curtain-up italic text-gold-600"
              style={{ animationDelay: "160ms" }}
            >
              on a film worth sharing.
            </span>
          </h1>

          <p
            className="mt-6 max-w-xl animate-curtain-up text-[15px] leading-relaxed text-ivory-muted sm:text-base"
            style={{ animationDelay: "240ms" }}
          >
            Choose a designed invitation, then tap the words on the video and type your own —
            in English, Hindi or Gujarati. It updates as you type, so what you see is exactly
            what arrives.
          </p>

          <div
            className="mt-9 flex animate-curtain-up flex-wrap items-center gap-3"
            style={{ animationDelay: "320ms" }}
          >
            <Link to="/templates" className="btn-gold">
              See all designs
            </Link>
            {featured && (
              <Link to={`/editor/${featured.slug}`} className="btn-brand-outline">
                Try {featured.name}
              </Link>
            )}
          </div>

          <div
            className="mt-10 flex animate-curtain-up flex-wrap items-center gap-x-8 gap-y-3 text-[11px] uppercase tracking-micro text-ivory-muted"
            style={{ animationDelay: "400ms" }}
          >
            <span>Full-HD video</span>
            <span>Printable card</span>
            <span>Delivered in minutes</span>
          </div>
        </div>

        {/* The card itself. */}
        <div className="animate-curtain-up" style={{ animationDelay: "200ms" }}>
          <div className="mx-auto w-full max-w-[360px] rounded-[20px] bg-ivory-surface p-3 shadow-[0_30px_70px_-30px_rgba(42,36,32,0.45)] ring-1 ring-gold-200">
            <div
              className="relative overflow-hidden rounded-2xl bg-ivory-veil"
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
              <p className="py-3 text-center text-[11px] uppercase tracking-micro text-ivory-muted">
                {featured.name}
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
