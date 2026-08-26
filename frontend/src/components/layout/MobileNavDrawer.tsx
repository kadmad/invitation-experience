import { useEffect } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { useAuthStore } from "@/store/authStore";
import { SITE_NAME } from "@/lib/site";
import { NAV_LINKS } from "./Navbar";

interface Props {
  open: boolean;
  onClose: () => void;
}

/** Full-screen black takeover rather than a side sheet: on a phone the
 *  storefront is a single column of film, and a partial overlay sliding in
 *  from the edge fought with the video underneath it. */
export default function MobileNavDrawer({ open, onClose }: Props) {
  const { user, logout, openAuthModal } = useAuthStore();
  const navigate = useNavigate();

  // Lock body scroll while the drawer is open.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  // Escape closes, same as tapping the rule at the top right.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const items = NAV_LINKS.filter((l) => (!l.auth || user) && (!l.admin || user?.is_admin));

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-cinema-void md:hidden">
      <div className="flex items-center justify-between px-5 py-4">
        <span className="cine-display text-[22px] text-cinema-bone">{SITE_NAME}</span>
        <button onClick={onClose} aria-label="Close menu" className="relative h-6 w-6 text-cinema-bone">
          <span className="absolute left-0 top-1/2 block h-px w-6 rotate-45 bg-current" />
          <span className="absolute left-0 top-1/2 block h-px w-6 -rotate-45 bg-current" />
        </button>
      </div>

      <nav className="flex flex-1 flex-col justify-center gap-1 px-5 pb-24">
        {items.map((l, i) => (
          <NavLink
            key={l.to}
            to={l.to}
            onClick={onClose}
            style={{ animationDelay: `${i * 55}ms` }}
            className={({ isActive }) =>
              [
                "cine-display animate-curtain-up border-b border-cinema-hair py-5 text-[40px] transition-colors",
                isActive ? "text-ember-300" : "text-cinema-bone",
              ].join(" ")
            }
          >
            {l.label}
          </NavLink>
        ))}

        {user ? (
          <>
            <NavLink
              to="/profile"
              onClick={onClose}
              style={{ animationDelay: `${items.length * 55}ms` }}
              className="cine-display animate-curtain-up border-b border-cinema-hair py-5 text-[40px] text-cinema-bone"
            >
              Profile
            </NavLink>
            <button
              onClick={() => {
                onClose();
                logout();
              }}
              className="cine-label mt-8 self-start text-rose-400"
            >
              Sign out
            </button>
          </>
        ) : (
          <button
            onClick={() => {
              onClose();
              openAuthModal();
            }}
            style={{ animationDelay: `${items.length * 55}ms` }}
            className="cine-display animate-curtain-up border-b border-cinema-hair py-5 text-left text-[40px] text-cinema-bone"
          >
            Sign in
          </button>
        )}
      </nav>

      <div className="px-5 pb-8">
        <button
          onClick={() => {
            onClose();
            navigate("/templates");
          }}
          className="btn-ember w-full text-center"
        >
          Start a film
        </button>
      </div>
    </div>
  );
}
