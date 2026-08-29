import { API_URL } from "@/api/client";

/**
 * The conversion funnel behind the admin dashboard.
 *
 * Separate from `analytics.ts`, which is Google Analytics page-view plumbing:
 * this one writes to our own `analytics_events` table and answers a different
 * question — how many people reached each step, on which design.
 *
 * It records that an interaction happened — a verb, a template, a visitor
 * token — and nothing about the person: no typed content, no names, no IP. The
 * visitor token is a random id kept in localStorage purely so one person counts
 * once rather than once per click; the server records the user id as well when
 * there is a session, and counts by that where it has one.
 *
 * Events are queued and flushed together, and a per-page-load `sent` set keeps
 * each milestone to once per visit — "watched 10s" means a visitor got that
 * far, not how many times they replayed it.
 */

export type FunnelEvent =
  | "landing_view"
  | "gallery_view"
  | "template_click"
  | "template_open"
  | "preview_play"
  | "preview_10s"
  | "preview_complete"
  | "edit_started"
  | "fields_complete"
  | "music_added"
  | "share_clicked"
  | "checkout_opened"
  | "payment_started"
  | "payment_paid";

const ANON_KEY = "bmm_visitor";
const FLUSH_MS = 4000;

interface Queued {
  event: FunnelEvent;
  template_id?: string | null;
  value?: number | null;
}

let queue: Queued[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
const sentOnce = new Set<string>();

function visitorId(): string {
  try {
    let id = localStorage.getItem(ANON_KEY);
    if (!id) {
      id = (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/-/g, "");
      localStorage.setItem(ANON_KEY, id);
    }
    return id;
  } catch {
    // Private mode: still send, just uncorrelated across page loads.
    return `nostore-${Math.random().toString(36).slice(2, 14)}`;
  }
}

export function flushFunnel() {
  if (queue.length === 0) return;
  const body = JSON.stringify({ anon_id: visitorId(), events: queue });
  queue = [];
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  const url = `${API_URL}/analytics/`;
  let token: string | null = null;
  try {
    token = localStorage.getItem("token");
  } catch {
    token = null;
  }
  // sendBeacon survives the page going away, which is exactly when a visit's
  // last events are queued — but it cannot carry an Authorization header, so a
  // signed-in visitor goes through fetch with keepalive instead.
  if (!token && typeof navigator !== "undefined" && navigator.sendBeacon) {
    navigator.sendBeacon(url, new Blob([body], { type: "application/json" }));
    return;
  }
  void fetch(url, {
    method: "POST",
    keepalive: true,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body,
  }).catch(() => {
    // Analytics must never surface to the customer or break a flow.
  });
}

/** Record an event. `once` (the default) keeps a milestone to one per visit. */
export function track(
  event: FunnelEvent,
  opts: { templateId?: string | null; value?: number | null; once?: boolean } = {},
) {
  const { templateId = null, value = null, once = true } = opts;
  if (once) {
    const key = `${event}:${templateId ?? ""}`;
    if (sentOnce.has(key)) return;
    sentOnce.add(key);
  }
  queue.push({ event, template_id: templateId, value });
  if (queue.length >= 20) {
    flushFunnel();
    return;
  }
  if (!timer) timer = setTimeout(flushFunnel, FLUSH_MS);
}

if (typeof document !== "undefined") {
  // pagehide covers the mobile case beforeunload misses.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushFunnel();
  });
  window.addEventListener("pagehide", flushFunnel);
}
