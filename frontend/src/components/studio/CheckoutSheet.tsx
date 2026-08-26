import { useEffect } from "react";
import WatermarkPreviewPopup from "@/components/editor/WatermarkPreviewPopup";
import type { Template } from "@/types";

interface Props {
  template: Template;
  tags: string[];
  fieldValues: Record<string, string>;

  watermarkOptIn: boolean;
  onWatermarkOptIn: (v: boolean) => void;

  isAdmin: boolean;
  actuallyRender: boolean;
  onActuallyRender: (v: boolean) => void;

  needsPhone: boolean;
  phoneNumber: string;
  phoneError: string;
  onPhoneChange: (v: string) => void;

  previewLink: string;
  onClose: () => void;
  onProceed: () => void;
}

/**
 * Checkout, as a sheet over the film rather than a dialog that replaces it —
 * the customer keeps seeing what they are buying while they confirm it.
 *
 * Carries the same four decisions as the invitation-video confirm dialog, and
 * they all still matter: a last look at the entered words, sharing the preview
 * for family approval, the watermark-for-a-discount opt-in (with a static,
 * honest preview of where that mark lands), and the one-time phone number the
 * order confirmation is sent to.
 */
export default function CheckoutSheet({
  template,
  tags,
  fieldValues,
  watermarkOptIn,
  onWatermarkOptIn,
  isAdmin,
  actuallyRender,
  onActuallyRender,
  needsPhone,
  phoneNumber,
  phoneError,
  onPhoneChange,
  previewLink,
  onClose,
  onProceed,
}: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const fullPaise = template.price ?? 9900;
  const discountPaise = template.discount_amount_paise ?? 0;
  const finalPaise = watermarkOptIn ? Math.max(fullPaise - discountPaise, 0) : fullPaise;
  const filled = tags.filter((t) => fieldValues[t]?.trim());

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center">
      <div className="absolute inset-0 bg-black/80 backdrop-blur-sm" onClick={onClose} />

      <div className="relative max-h-[92svh] w-full overflow-y-auto border border-cinema-hair bg-cinema-shell sm:max-w-3xl">
        <header className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-cinema-hair bg-cinema-shell px-6 py-5">
          <div>
            <p className="cine-label">Final cut</p>
            <h2 className="cine-display mt-1.5 text-[28px] text-cinema-bone">{template.name}</h2>
          </div>
          <button onClick={onClose} aria-label="Close" className="relative mt-2 h-5 w-5 text-cinema-smoke hover:text-cinema-bone">
            <span className="absolute left-0 top-1/2 block h-px w-5 rotate-45 bg-current" />
            <span className="absolute left-0 top-1/2 block h-px w-5 -rotate-45 bg-current" />
          </button>
        </header>

        <div className="grid gap-8 p-6 sm:grid-cols-2">
          <div>
            <p className="cine-label mb-3">What goes on the film</p>
            {filled.length > 0 ? (
              <dl className="border-t border-cinema-hair">
                {filled.map((tag) => (
                  <div key={tag} className="flex justify-between gap-4 border-b border-cinema-hair py-2.5 text-sm">
                    <dt className="text-cinema-smoke">{tag.replace(/_/g, " ")}</dt>
                    <dd className="text-right font-medium text-cinema-bone">{fieldValues[tag]}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="border border-dashed border-cinema-hair px-4 py-6 text-center text-sm text-cinema-smoke">
                Nothing typed yet — the film will use the placeholder words.
              </p>
            )}

            <a
              href={`https://wa.me/?text=${encodeURIComponent(
                `Please have a look at our invitation film and tell me if it looks right:\n${previewLink}`,
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-brand-outline mt-6 block text-center"
            >
              Get family approval first
            </a>
            <p className="mt-2 text-center text-[11px] text-cinema-smoke">
              Only the film is shared — your details stay private
            </p>
          </div>

          <div className="sm:border-l sm:border-cinema-hair sm:pl-8">
            {!isAdmin && discountPaise > 0 && (
              <>
                <label className="flex cursor-pointer select-none items-start gap-3">
                  <input
                    type="checkbox"
                    checked={watermarkOptIn}
                    onChange={(e) => onWatermarkOptIn(e.target.checked)}
                    className="mt-1 h-4 w-4 shrink-0 accent-[#E9A63C]"
                  />
                  <span className="text-sm leading-snug text-cinema-smoke">
                    Take ₹{(discountPaise / 100).toFixed(0)} off and let a small mark sit in one
                    corner of the film
                  </span>
                </label>

                {/* Always mounted and animated by grid-rows so the sheet grows
                    as a morph rather than a jump. */}
                <div
                  className={`grid transition-[grid-template-rows] duration-300 ease-in-out ${
                    watermarkOptIn ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
                  }`}
                >
                  <div className="overflow-hidden pt-4">
                    <WatermarkPreviewPopup template={template} />
                  </div>
                </div>
              </>
            )}

            {import.meta.env.DEV && isAdmin && (
              <label className="mb-4 flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={actuallyRender}
                  onChange={(e) => onActuallyRender(e.target.checked)}
                  className="h-4 w-4 accent-[#E9A63C]"
                />
                <span className="text-sm text-cinema-smoke">Actually render the video</span>
              </label>
            )}

            {needsPhone && (
              <div className="mb-5 mt-5">
                <p className="cine-label mb-2">Mobile number, for your order confirmation</p>
                <div className="flex items-center border-b border-cinema-hair focus-within:border-ember-400">
                  <span className="pr-3 text-sm text-cinema-smoke">+91</span>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    placeholder="10-digit mobile number"
                    value={phoneNumber}
                    onChange={(e) => onPhoneChange(e.target.value)}
                    className="input-field border-0"
                  />
                </div>
                {phoneError && <p className="mt-2 text-xs text-rose-400">{phoneError}</p>}
              </div>
            )}

            {/* Total + action, pinned to the foot of the sheet: on a laptop the
                watermark preview pushes them past the fold, and the one thing
                that must never need hunting for is the pay button. */}
            <div className="sticky bottom-0 -mx-6 mt-6 border-t border-cinema-hair bg-cinema-shell px-6 pb-6 pt-5 sm:mx-0 sm:px-0">
            <div className="flex items-baseline justify-between">
              <span className="cine-label">Total</span>
              <span className="flex items-baseline gap-2">
                {watermarkOptIn && discountPaise > 0 && (
                  <span className="relative text-sm text-cinema-smoke">
                    ₹{(fullPaise / 100).toFixed(0)}
                    <span className="absolute left-0 top-1/2 h-px w-full origin-left animate-slice-in bg-cinema-smoke" />
                  </span>
                )}
                <span key={finalPaise} className="cine-display animate-slide-up text-[32px] text-cinema-bone">
                  ₹{(finalPaise / 100).toFixed(0)}
                </span>
              </span>
            </div>

            <button onClick={onProceed} className="btn-ember mt-4 w-full text-center">
              {isAdmin
                ? import.meta.env.DEV && !actuallyRender
                  ? "Skip render (dev)"
                  : "Render now (admin)"
                : "Pay and render"}
            </button>

            {!isAdmin && (
              <p className="mt-3 text-center text-[11px] text-cinema-smoke">
                You'll be taken to a secure payment page
              </p>
            )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
