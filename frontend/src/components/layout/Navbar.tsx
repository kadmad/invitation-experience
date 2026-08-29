import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useAuthStore } from "@/store/authStore";
import { SITE_NAME } from "@/lib/site";
import MobileNavDrawer from "./MobileNavDrawer";

/** Nav links shared by the desktop bar and the mobile drawer. `auth` marks the
 *  ones that only exist once someone is signed in. */
export const NAV_LINKS: { to: string; label: string; auth?: boolean; admin?: boolean }[] = [
  { to: "/templates", label: "Gallery" },
  { to: "/my-customizations", label: "Drafts", auth: true },
  { to: "/my-orders", label: "Orders", auth: true },
  { to: "/admin", label: "Console", auth: true, admin: true },
];

export default function Navbar() {
  const { user, logout, openAuthModal } = useAuthStore();
  const { pathname } = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [lit, setLit] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!profileMenuOpen) return;
    const onClickOutside = (e: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [profileMenuOpen]);

  // The bar starts as bare type floating over the hero film and only gains a
  // ground once the page has scrolled past it. Two thresholds rather than one
  // so trackpad momentum hovering on the boundary can't flip the state (and
  // retrigger the transition) on every scroll event.
  useEffect(() => {
    const LIGHT_AT = 72;
    const DIM_AT = 24;
    const onScroll = () => {
      setLit((prev) => (prev ? window.scrollY > DIM_AT : window.scrollY > LIGHT_AT));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // The studio owns its own chrome and never wants a translucent bar sliding
  // over the canvas, so the header is opaque there from the first pixel.
  const isStudio = pathname.startsWith("/editor/");
  const solid = lit || isStudio;

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    [
      "inv-label transition-colors duration-200 hover:text-lumen-ink",
      isActive ? "text-lumen-ink" : "text-lumen-muted",
    ].join(" ");

  return (
    <>
      <nav
        className={[
          "sticky top-0 z-50 transition-colors duration-500",
          solid
            ? "border-b border-lumen-line/70 bg-lumen-page/70 shadow-[0_8px_24px_-18px_rgba(23,20,42,0.5)] backdrop-blur-xl backdrop-saturate-150"
            // Transparent at the top of the page so the drifting colour field
            // runs behind the header instead of being cut off by a white band.
            : "border-b border-transparent bg-transparent",
        ].join(" ")}
      >
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-6 px-5 py-4 sm:px-8">
          {/* Wordmark. Deliberately typographic rather than the old raster
              logo: the identity is still a placeholder, and swapping a string
              in lib/site.ts is the whole job when the real one lands. */}
          <Link to="/" className="group flex min-h-11 items-center gap-2.5">
            <span className="inv-display text-[22px] text-lumen-ink sm:text-[26px]">
              {SITE_NAME}
            </span>
            <span className="hidden h-1.5 w-1.5 rounded-full bg-aurora-400 transition-opacity duration-300 group-hover:opacity-100 sm:block sm:opacity-40" />
          </Link>

          <div className="hidden items-center gap-8 md:flex">
            {NAV_LINKS.filter((l) => (!l.auth || user) && (!l.admin || user?.is_admin)).map((l) => (
              <NavLink key={l.to} to={l.to} className={linkClass}>
                {l.label}
              </NavLink>
            ))}

            {user ? (
              <div className="relative" ref={profileMenuRef}>
                <button
                  type="button"
                  onClick={() => setProfileMenuOpen((v) => !v)}
                  className="flex items-center gap-2"
                  aria-haspopup="menu"
                  aria-expanded={profileMenuOpen}
                >
                  <Avatar user={user} />
                  <svg
                    className={`h-3 w-3 text-lumen-muted transition-transform duration-200 ${profileMenuOpen ? "rotate-180" : ""}`}
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>

                {profileMenuOpen && (
                  <div
                    role="menu"
                    className="inv-panel absolute right-0 top-full z-50 mt-3 w-48 py-1"
                  >
                    <Link
                      to="/profile"
                      role="menuitem"
                      onClick={() => setProfileMenuOpen(false)}
                      className="block px-4 py-2.5 text-sm text-lumen-ink transition-colors hover:bg-lumen-veil"
                    >
                      Profile
                    </Link>
                    <button
                      role="menuitem"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        logout();
                      }}
                      className="w-full px-4 py-2.5 text-left text-sm text-rose-400 transition-colors hover:bg-lumen-veil"
                    >
                      Sign out
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button onClick={() => openAuthModal()} className="inv-label hover:text-lumen-ink">
                Sign in
              </button>
            )}

            <Link to="/templates" className="btn-aurora">
              Create invitation
            </Link>
          </div>

          <div className="flex items-center gap-3 md:hidden">
            {user && <Avatar user={user} />}
            <button
              onClick={() => setDrawerOpen(true)}
              aria-label="Open menu"
              /* 44px of touchable area around a 20px mark — the rules stay
                 hairline, the target does not. */
              className="-mr-2 flex h-11 w-11 flex-col items-center justify-center text-lumen-ink"
            >
              {/* Two rules, not three — quieter than a standard hamburger and
                  in keeping with the hairline language everywhere else. */}
              <span className="block h-px w-6 bg-current" />
              <span className="mt-2 block h-px w-6 bg-current" />
            </button>
          </div>
        </div>
      </nav>

      <MobileNavDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />
    </>
  );
}

function Avatar({ user }: { user: { avatar_url?: string | null; full_name?: string | null; first_name?: string | null } }) {
  if (user.avatar_url) {
    return (
      <img
        src={user.avatar_url}
        alt={user.full_name || "Account"}
        referrerPolicy="no-referrer"
        className="h-8 w-8 rounded-full object-cover ring-1 ring-lumen-line"
      />
    );
  }
  return (
    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-lumen-veil text-xs font-semibold text-aurora-600 ring-1 ring-lumen-line">
      {user.first_name?.charAt(0)?.toUpperCase() || user.full_name?.charAt(0)?.toUpperCase() || "U"}
    </div>
  );
}
