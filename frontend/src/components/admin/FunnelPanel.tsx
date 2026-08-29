import { useEffect, useState } from "react";
import client from "@/api/client";

interface Step {
  key: string;
  label: string;
  visitors: number;
}
interface Row {
  template_id: string | null;
  template_name: string;
  slug: string | null;
  opened: number;
  played: number;
  watched_10s: number;
  completed: number;
  edited: number;
  fields_complete: number;
  shared: number;
  checkout_opened: number;
  paid: number;
  filled_but_no_checkout: number;
  checkout_but_no_payment: number;
}
interface Funnel {
  days: number;
  steps: Step[];
  templates: Row[];
  total_visitors: number;
  signed_in_visitors: number;
}

const RANGES = [7, 30, 90] as const;

/**
 * Where visitors get to, and where they stop.
 *
 * Every figure is *distinct visitors*, not events: someone who replays a
 * preview five times is one person deciding, and counting the replays would
 * make the most indecisive designs look like the most popular.
 */
export default function FunnelPanel() {
  const [days, setDays] = useState<number>(30);
  const [data, setData] = useState<Funnel | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    client
      .get<Funnel>("/admin/analytics/funnel", { params: { days } })
      .then(({ data }) => {
        if (!cancelled) {
          setData(data);
          setError("");
        }
      })
      .catch(() => !cancelled && setError("Couldn't load the funnel"))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [days]);

  const top = data?.steps[0]?.visitors ?? 0;

  return (
    <section className="rounded-2xl border border-edge bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-ink">Visitor funnel</h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            Distinct people, not clicks. Anonymous visitors are counted too.
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-lg bg-surface-alt p-0.5">
          {RANGES.map((d) => (
            <button
              key={d}
              onClick={() => setDays(d)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                days === d ? "bg-white text-ink shadow-sm" : "text-ink-muted hover:text-ink"
              }`}
            >
              {d} days
            </button>
          ))}
        </div>
      </div>

      {loading && <p className="mt-6 text-sm text-ink-muted">Loading…</p>}
      {error && <p className="mt-6 text-sm text-rose-600">{error}</p>}

      {data && !loading && (
        <>
          <div className="mt-5 flex flex-wrap gap-6 text-sm">
            <span>
              <span className="text-lg font-semibold text-ink">{data.total_visitors}</span>{" "}
              <span className="text-ink-muted">visitors</span>
            </span>
            <span>
              <span className="text-lg font-semibold text-ink">{data.signed_in_visitors}</span>{" "}
              <span className="text-ink-muted">signed in</span>
            </span>
          </div>

          {/* The funnel itself. Bars are relative to the widest step, and each
              row carries the share of the step above it — the drop between two
              rows is the thing worth spending money on. */}
          <ol className="mt-5 space-y-1.5">
            {data.steps.map((s, i) => {
              const prev = i > 0 ? data.steps[i - 1].visitors : s.visitors;
              const pct = top > 0 ? (s.visitors / top) * 100 : 0;
              const keep = prev > 0 ? Math.round((s.visitors / prev) * 100) : null;
              return (
                <li key={s.key} className="flex items-center gap-3">
                  <span className="w-44 shrink-0 text-xs text-ink-muted">{s.label}</span>
                  <span className="relative h-6 flex-1 overflow-hidden rounded bg-surface-alt">
                    <span
                      className="absolute inset-y-0 left-0 rounded bg-primary-500/80"
                      style={{ width: `${Math.max(pct, s.visitors > 0 ? 2 : 0)}%` }}
                    />
                  </span>
                  <span className="w-12 shrink-0 text-right text-sm font-medium text-ink tabular-nums">
                    {s.visitors}
                  </span>
                  <span className="w-12 shrink-0 text-right text-[11px] text-ink-muted tabular-nums">
                    {i === 0 || keep === null ? "" : `${keep}%`}
                  </span>
                </li>
              );
            })}
          </ol>

          <h3 className="mt-8 text-sm font-semibold text-ink">By design</h3>
          <p className="mt-0.5 text-xs text-ink-muted">
            Sorted by how many people watched 10 seconds or more — the clearest signal that a
            design holds attention.
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead>
                <tr className="border-b border-edge text-left text-[11px] uppercase tracking-wide text-ink-muted">
                  <th className="py-2 pr-3 font-medium">Design</th>
                  <th className="py-2 px-2 text-right font-medium">Opened</th>
                  <th className="py-2 px-2 text-right font-medium">Played</th>
                  <th className="py-2 px-2 text-right font-medium" title="Watched 10 seconds or more">
                    10s+
                  </th>
                  <th className="py-2 px-2 text-right font-medium">Finished</th>
                  <th className="py-2 px-2 text-right font-medium">Typed</th>
                  <th className="py-2 px-2 text-right font-medium" title="Filled in every field">
                    Filled
                  </th>
                  <th className="py-2 px-2 text-right font-medium">Shared</th>
                  <th className="py-2 px-2 text-right font-medium">Checkout</th>
                  <th className="py-2 px-2 text-right font-medium">Paid</th>
                  <th className="py-2 px-2 text-right font-medium text-amber-700" title="Filled everything in but never opened checkout">
                    Filled, no checkout
                  </th>
                  <th className="py-2 pl-2 text-right font-medium text-rose-700" title="Opened checkout but never paid">
                    Checkout, no pay
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.templates.length === 0 && (
                  <tr>
                    <td colSpan={12} className="py-6 text-center text-ink-muted">
                      Nothing recorded in this period yet.
                    </td>
                  </tr>
                )}
                {data.templates.map((r) => (
                  <tr key={r.template_id ?? r.template_name} className="border-b border-edge/60">
                    <td className="py-2 pr-3 font-medium text-ink">{r.template_name}</td>
                    <td className="px-2 text-right tabular-nums">{r.opened}</td>
                    <td className="px-2 text-right tabular-nums">{r.played}</td>
                    <td className="px-2 text-right font-semibold tabular-nums text-ink">{r.watched_10s}</td>
                    <td className="px-2 text-right tabular-nums">{r.completed}</td>
                    <td className="px-2 text-right tabular-nums">{r.edited}</td>
                    <td className="px-2 text-right tabular-nums">{r.fields_complete}</td>
                    <td className="px-2 text-right tabular-nums">{r.shared}</td>
                    <td className="px-2 text-right tabular-nums">{r.checkout_opened}</td>
                    <td className="px-2 text-right font-semibold tabular-nums text-ink">{r.paid}</td>
                    <td className="px-2 text-right tabular-nums text-amber-700">{r.filled_but_no_checkout}</td>
                    <td className="pl-2 text-right tabular-nums text-rose-700">{r.checkout_but_no_payment}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
