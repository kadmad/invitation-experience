import { Link } from "react-router-dom";
import { useAuthStore } from "@/store/authStore";
import {
  LEGAL_ADDRESS,
  SITE_NAME,
  SITE_TAGLINE,
  SUPPORT_EMAIL,
  SUPPORT_PHONE,
} from "@/lib/site";

const publicProductLinks = [{ to: "/templates", label: "Gallery" }];
const authedProductLinks = [
  { to: "/my-customizations", label: "Drafts" },
  { to: "/my-orders", label: "Orders" },
];

const legalLinks = [
  { to: "/terms", label: "Terms" },
  { to: "/privacy", label: "Privacy" },
  { to: "/refund", label: "Refunds" },
];

export default function Footer() {
  const { user } = useAuthStore();
  const productLinks = user ? [...publicProductLinks, ...authedProductLinks] : publicProductLinks;

  return (
    <footer className="mt-16 border-t border-lumen-line bg-lumen-page sm:mt-24">
      {/* End card: the closing frame of the page, oversized on purpose so the
          site ends on a title rather than trailing off into small print. */}
      <div className="mx-auto max-w-[1600px] px-5 pb-10 pt-10 sm:px-8 sm:pt-16">
        <Link to="/templates" className="group block">
          <p className="inv-label mb-4">The next one is yours</p>
          <h2 className="inv-display text-[clamp(1.9rem,6vw,3.25rem)] leading-[1.05] text-lumen-ink transition-colors duration-500 group-hover:text-aurora-600">
            Create invitation
          </h2>
        </Link>

        <div className="mt-10 grid gap-8 border-t border-lumen-line pt-8 sm:mt-16 sm:grid-cols-2 sm:gap-10 sm:pt-10 lg:grid-cols-4">
          <div>
            <p className="inv-display text-[19px] text-lumen-ink">{SITE_NAME}</p>
            <p className="mt-3 max-w-xs text-sm leading-relaxed text-lumen-muted">{SITE_TAGLINE}</p>
          </div>

          <FooterColumn title="Product">
            {productLinks.map((l) => (
              <FooterLink key={l.to} to={l.to} label={l.label} />
            ))}
          </FooterColumn>

          <FooterColumn title="Legal">
            {legalLinks.map((l) => (
              <FooterLink key={l.to} to={l.to} label={l.label} />
            ))}
          </FooterColumn>

          <FooterColumn title="Contact">
            <li>
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="inline-flex min-h-10 items-center text-lumen-muted transition-colors hover:text-lumen-ink"
              >
                {SUPPORT_EMAIL}
              </a>
            </li>
            <li>
              <a
                href={`tel:${SUPPORT_PHONE.replace(/\s/g, "")}`}
                className="inline-flex min-h-10 items-center text-lumen-muted transition-colors hover:text-lumen-ink"
              >
                {SUPPORT_PHONE}
              </a>
            </li>
            <li className="max-w-xs leading-relaxed text-lumen-muted/70">{LEGAL_ADDRESS}</li>
          </FooterColumn>
        </div>

        <div className="mt-12 flex flex-col gap-2 border-t border-lumen-line pt-6 text-[11px] tracking-[0.01em] text-lumen-muted sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {new Date().getFullYear()} {SITE_NAME}
          </p>
          <p>Made for Indian celebrations</p>
        </div>
      </div>
    </footer>
  );
}

function FooterColumn({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h2 className="inv-label mb-4">{title}</h2>
      <ul className="space-y-2.5 text-sm">{children}</ul>
    </div>
  );
}

function FooterLink({ to, label }: { to: string; label: string }) {
  return (
    <li>
      <Link to={to} className="inline-flex min-h-10 items-center text-lumen-muted transition-colors hover:text-lumen-ink">
        {label}
      </Link>
    </li>
  );
}
