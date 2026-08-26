import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { listTemplates } from "@/api/templates";
import { listCategories } from "@/api/categories";
import { getTemplateVideoSrc } from "@/lib/templateVideo";
import { useSeo } from "@/lib/seo";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import FilmTile from "@/components/cinema/FilmTile";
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
      <section className="border-t border-cinema-hair py-16 sm:py-24">
        <div className="mx-auto flex max-w-[1600px] items-end justify-between px-5 sm:px-8">
          <div>
            <p className="cine-label">Now showing</p>
            <h2 className="cine-display mt-3 text-[40px] text-cinema-bone sm:text-[56px]">
              Films for every occasion
            </h2>
          </div>
          <Link to="/templates" className="cine-label hidden shrink-0 pb-3 hover:text-cinema-bone sm:block">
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
      <section className="border-t border-cinema-hair py-16 sm:py-24">
        <div className="mx-auto max-w-[1600px] px-5 sm:px-8">
          <p className="cine-label">How it plays</p>
          <div className="mt-10 grid gap-px border border-cinema-hair bg-cinema-hair sm:grid-cols-3">
            {STEPS.map((s) => (
              <div key={s.n} className="bg-cinema-pit p-8 sm:p-10">
                <span className="cine-display text-[56px] leading-none text-cinema-hair">{s.n}</span>
                <h3 className="cine-display mt-6 text-[28px] text-cinema-bone">{s.title}</h3>
                <p className="mt-3 text-sm leading-relaxed text-cinema-smoke">{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Occasions ────────────────────────────────────────────────────── */}
      {categories.length > 0 && (
        <section className="border-t border-cinema-hair py-16 sm:py-24">
          <div className="mx-auto max-w-[1600px] px-5 sm:px-8">
            <p className="cine-label">Occasions</p>
            <ul className="mt-8">
              {categories.map((c) => (
                <li key={c.id}>
                  <Link
                    to={`/templates?category=${c.slug}`}
                    className="group flex items-baseline justify-between gap-6 border-b border-cinema-hair py-6 transition-colors hover:border-ember-400/50"
                  >
                    <span className="cine-display text-[32px] text-cinema-bone transition-colors group-hover:text-ember-300 sm:text-[44px]">
                      {c.name}
                    </span>
                    <span className="cine-label shrink-0 transition-colors group-hover:text-ember-300">View →</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* ── What you get ─────────────────────────────────────────────────── */}
      <section className="border-t border-cinema-hair py-16 sm:py-24">
        <div className="mx-auto grid max-w-[1600px] gap-10 px-5 sm:px-8 lg:grid-cols-2">
          <h2 className="cine-display text-[40px] leading-[0.95] text-cinema-bone sm:text-[64px]">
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
              <li key={title} className="border-b border-cinema-hair py-5">
                <p className="text-[15px] font-medium text-cinema-bone">{title}</p>
                <p className="mt-1.5 text-sm leading-relaxed text-cinema-smoke">{body}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ── FAQ ──────────────────────────────────────────────────────────── */}
      <section className="border-t border-cinema-hair py-16 sm:py-24">
        <div className="mx-auto max-w-[900px] px-5 sm:px-8">
          <p className="cine-label">Questions</p>
          <div className="mt-8">
            {FAQS.map((faq) => (
              <details key={faq.q} className="group border-b border-cinema-hair py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-6">
                  <h3 className="text-[17px] text-cinema-bone">{faq.q}</h3>
                  <span className="shrink-0 text-cinema-smoke transition-transform duration-300 group-open:rotate-45">
                    +
                  </span>
                </summary>
                <p className="mt-4 max-w-2xl text-sm leading-relaxed text-cinema-smoke">{faq.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}

/** Full-bleed opening frame. The featured template's own preview render plays
 *  behind the title when one exists; otherwise the section stays on black and
 *  the type carries it alone (never the raw source upload — see FilmTile). */
function Hero({ featured }: { featured: Template | null }) {
  const [src, setSrc] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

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
    <section className="vignette relative flex min-h-[92svh] items-end overflow-hidden">
      {src && (
        <video
          ref={videoRef}
          src={src}
          muted
          loop
          playsInline
          autoPlay
          onPlaying={() => setPlaying(true)}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-[1200ms] ${
            playing ? "opacity-45" : "opacity-0"
          }`}
        />
      )}

      <div className="relative z-10 mx-auto w-full max-w-[1600px] px-5 pb-16 pt-32 sm:px-8 sm:pb-24">
        <p className="cine-label animate-curtain-up">{SITE_NAME} presents</p>

        <h1 className="cine-display mt-6 max-w-[16ch] text-[clamp(3rem,11vw,9rem)] text-cinema-bone">
          <span className="block animate-curtain-up" style={{ animationDelay: "80ms" }}>
            Your invitation,
          </span>
          <span className="block animate-curtain-up italic text-ember-300" style={{ animationDelay: "160ms" }}>
            shot like a film.
          </span>
        </h1>

        <p
          className="mt-8 max-w-xl animate-curtain-up text-base leading-relaxed text-cinema-smoke sm:text-lg"
          style={{ animationDelay: "240ms" }}
        >
          Pick a designed film, then click the words on the video and type your own.
          No forms, no waiting to see it — the film changes as you type.
        </p>

        <div
          className="mt-10 flex flex-wrap items-center gap-4 animate-curtain-up"
          style={{ animationDelay: "320ms" }}
        >
          <Link to="/templates" className="btn-ember">
            Browse the gallery
          </Link>
          {featured && (
            <Link to={`/editor/${featured.slug}`} className="btn-brand-outline">
              Try {featured.name}
            </Link>
          )}
        </div>
      </div>

      {/* Scroll cue: a single hairline that breathes. */}
      <div className="absolute bottom-6 left-1/2 z-10 hidden -translate-x-1/2 sm:block">
        <div className="h-12 w-px animate-ember-pulse bg-gradient-to-b from-transparent to-ember-400" />
      </div>
    </section>
  );
}
