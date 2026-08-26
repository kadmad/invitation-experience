import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { listTemplates } from "@/api/templates";
import { listCategories } from "@/api/categories";
import { useSeo } from "@/lib/seo";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import { DUMMY_TEMPLATES } from "@/lib/dummyTemplates";
import FilmTile from "@/components/cinema/FilmTile";
import type { Category, Template } from "@/types";

/**
 * The gallery. One wall of moving film, filtered by occasion — the browse
 * step exists only to get someone into the studio, so there is no card chrome,
 * no pagination and no sort control to slow that down. Everything loaded is on
 * the page; the rail-of-tiles component handles lazily fetching each preview.
 *
 * The category is carried in the URL (`?category=<slug>`) so a filtered wall
 * is a shareable, linkable thing — the landing page's occasion list links
 * straight into it.
 */
export default function GalleryPage() {
  const [params, setParams] = useSearchParams();
  const categorySlug = params.get("category") ?? "";
  const [search, setSearch] = useState("");
  const [templates, setTemplates] = useState<Template[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);

  useSeo({
    title: "The gallery — invitation films",
    description:
      "Every invitation film we make: weddings, engagements, birthdays and housewarmings. Open any one and type your own names, date and venue straight onto the video.",
    path: "/templates",
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: "Invitation film gallery",
      url: `${SITE_URL}/templates`,
      isPartOf: { "@type": "WebSite", name: SITE_NAME, url: SITE_URL },
    },
  });

  useEffect(() => {
    listCategories().then(setCategories).catch(() => setCategories([]));
  }, []);

  // The API filters by category id; the URL carries the slug (readable, and
  // stable if ids ever change), so the two are joined here once categories
  // have loaded.
  const categoryId = useMemo(
    () => categories.find((c) => c.slug === categorySlug)?.id ?? "",
    [categories, categorySlug],
  );

  useEffect(() => {
    if (categorySlug && !categoryId && categories.length === 0) return; // wait for the join
    setLoading(true);
    listTemplates(categoryId || undefined, search || undefined)
      .then(setTemplates)
      .catch(() => setTemplates([]))
      .finally(() => setLoading(false));
  }, [categoryId, categorySlug, categories.length, search]);

  const selectCategory = (slug: string) => {
    const next = new URLSearchParams(params);
    if (slug) next.set("category", slug);
    else next.delete("category");
    setParams(next, { replace: true });
  };

  // Nothing at all and nothing asked for: show the placeholder wall so the
  // layout reads immediately. A real search or filter that comes up empty
  // still gets the honest empty state below.
  const unfiltered = !search && !categorySlug;
  const shown = templates.length === 0 && unfiltered && !loading ? DUMMY_TEMPLATES : templates;
  const activeCategory = categories.find((c) => c.slug === categorySlug);

  return (
    <div className="mx-auto max-w-[1600px] px-5 pb-24 pt-28 sm:px-8">
      <header className="border-b border-cinema-hair pb-10">
        <p className="cine-label">{activeCategory ? activeCategory.name : "Every film"}</p>
        <h1 className="cine-display mt-4 text-[clamp(2.75rem,8vw,6rem)] leading-[0.9] text-cinema-bone">
          {activeCategory ? activeCategory.name : "The gallery"}
        </h1>
        {activeCategory?.description && (
          <p className="mt-5 max-w-2xl text-sm leading-relaxed text-cinema-smoke">
            {activeCategory.description}
          </p>
        )}
      </header>

      {/* Filter row: occasions as type, search as a bare underline. No
          drop-downs — the whole control strip is one line of the same
          typographic language as the rest of the page. */}
      <div className="sticky top-[68px] z-30 -mx-5 mb-10 flex flex-col gap-4 border-b border-cinema-hair bg-cinema-pit/90 px-5 py-4 backdrop-blur-xl sm:-mx-8 sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <div className="flex gap-6 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <FilterChip label="All" active={!categorySlug} onClick={() => selectCategory("")} />
          {categories.map((c) => (
            <FilterChip
              key={c.id}
              label={c.name}
              active={categorySlug === c.slug}
              onClick={() => selectCategory(c.slug)}
            />
          ))}
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search films"
          className="input-field w-full border-b border-cinema-hair sm:w-56"
        />
      </div>

      {loading && templates.length === 0 ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="skeleton aspect-[9/16] w-full" />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <div className="border border-cinema-hair py-24 text-center">
          <p className="cine-display text-[32px] text-cinema-bone">Nothing playing here yet</p>
          <p className="mt-3 text-sm text-cinema-smoke">
            Try another occasion, or clear the search.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {shown.map((t, i) => (
            <FilmTile key={t.id} template={t} index={i} showPrice />
          ))}
        </div>
      )}
    </div>
  );
}

function FilterChip({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={[
        "cine-label shrink-0 whitespace-nowrap border-b-2 pb-1 transition-colors duration-200",
        active
          ? "border-ember-400 text-cinema-bone"
          : "border-transparent text-cinema-smoke hover:text-cinema-bone",
      ].join(" ")}
    >
      {label}
    </button>
  );
}
