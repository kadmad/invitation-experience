/**
 * Carrying what the customer typed into a shared preview link.
 *
 * The share link is opened by someone else, on another device, with no account
 * — so nothing the studio keeps locally (the guest draft in localStorage, or
 * the server-side draft, which is per-user) reaches them. Without the values in
 * the URL the recipient is shown the stock template, and the customer thinks
 * they shared their invitation when they shared an advert for it.
 *
 * Values ride in the query string as URL-safe base64 of UTF-8 JSON: names are
 * routinely Gujarati or Devanagari, which plain btoa cannot encode.
 */

/** Ceilings, so a hand-edited link can't push an absurd payload into the
 *  preview. These are far above any real invitation. */
const MAX_KEYS = 40;
const MAX_VALUE_CHARS = 200;
const MAX_PARAM_CHARS = 4000;

export interface SharePayload {
  /** Tag values — what was typed into each field. */
  v?: Record<string, string>;
  /** Whole-line overrides, when the customer is in advanced mode. */
  o?: Record<string, string>;
}

export function encodeSharePayload(payload: SharePayload): string {
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeSharePayload(param: string | null): SharePayload | null {
  if (!param || param.length > MAX_PARAM_CHARS) return null;
  try {
    const b64 = param.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(b64);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    if (!parsed || typeof parsed !== "object") return null;
    return { v: clean(parsed.v), o: clean(parsed.o) };
  } catch {
    // A truncated or hand-mangled link shows the plain template rather than
    // failing the page.
    return null;
  }
}

function clean(input: unknown): Record<string, string> | undefined {
  if (!input || typeof input !== "object") return undefined;
  const out: Record<string, string> = {};
  let n = 0;
  for (const [k, val] of Object.entries(input as Record<string, unknown>)) {
    if (n >= MAX_KEYS) break;
    if (typeof val !== "string") continue;
    out[k] = val.slice(0, MAX_VALUE_CHARS);
    n++;
  }
  return Object.keys(out).length ? out : undefined;
}
