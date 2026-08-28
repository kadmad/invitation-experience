import { useEffect, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import Navbar from "./Navbar";
import Footer from "./Footer";

/** Routes that own the whole viewport and supply their own edge-to-edge
 *  layout. Everything else is poured into the centred reading column below.
 *
 *  The studio is the important one: its canvas needs every pixel of width,
 *  and the old capped column left the video floating in a narrow strip. */
const FULL_BLEED = [/^\/$/, /^\/editor\//, /^\/watch\//, /^\/templates$/];

/** Customer-facing shell only. The /admin tree renders AdminLayout directly as
 *  a top-level route (see App.tsx) so the console can use the full viewport —
 *  it must not be wrapped in this.
 *
 *  `theme-invite` is applied here and nowhere else. That single class is what
 *  re-points the semantic colour variables (--c-page, --c-ink, ...) to the
 *  storefront's dark palette, so every already-tokenised customer page turns
 *  with it while the admin console — which never renders inside this subtree —
 *  keeps the light theme it shares with the invitation-video repo. */
export default function PageLayout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const fullBleed = FULL_BLEED.some((re) => re.test(pathname));

  // The theme class alone can't colour the area *behind* the app: iOS
  // rubber-band scrolling and desktop overscroll both reveal the document
  // ground, which would flash the admin theme's own near-white. Marking
  // <html> while a customer route is mounted keeps that gutter porcelain, and
  // removing it on unmount hands the ground back to /admin.
  useEffect(() => {
    document.documentElement.classList.add("invite-root");
    return () => document.documentElement.classList.remove("invite-root");
  }, []);

  return (
    <div className="theme-invite min-h-screen bg-page text-ink antialiased">
      {/* The living ground: three wide colour blobs drifting behind the whole
          storefront, fixed and inert. It sits at z-0 and the shell below at
          z-10, so the page is lit from behind without anything of the app
          moving. */}
      <div className="aurora-field" aria-hidden="true">
        <span /><span /><span />
      </div>

      <div className="aurora-above">
        <Navbar />

        <main className={fullBleed ? "" : "mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-14"}>
          {children}
        </main>

        <Footer />
      </div>
    </div>
  );
}
