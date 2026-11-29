"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/cn";
import type { RateEntry } from "@/components/trip/rates-panel";
import { CollapsibleLine, RateCell } from "./rate-cell";
import { RatesRefreshButton } from "./rates-refresh-button";

/** The sun tile: one cell per foreign currency, and the missing-rates line (MONEY.md §6). */
export function RatesStrip({
  tripId,
  homeCurrency,
  rates,
  note,
  missingLine,
  leadCurrency,
  className,
  style,
}: {
  tripId: string;
  homeCurrency: string;
  rates: RateEntry[];
  note: string | null;
  missingLine: string | null;
  leadCurrency?: string;
  className?: string;
  style?: CSSProperties;
}) {
  const headingId = useId();
  // The refresh revalidates the page, so new rates arrive straight away: the note is held by a timer, not by the props.
  const [justRefreshed, setJustRefreshed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  function onRefreshed() {
    clearTimeout(timer.current);
    setJustRefreshed(true);
    timer.current = setTimeout(() => setJustRefreshed(false), 60_000);
  }
  const shownNote = justRefreshed ? "Updated just now" : note;
  if (rates.length === 0) return null;
  const ordered = leadCurrency ? [...rates].sort((a, b) => Number(b.currency === leadCurrency) - Number(a.currency === leadCurrency)) : rates;

  return (
    <section
      aria-labelledby={headingId}
      data-slot="rates-strip"
      className={cn("rounded-xl border-2 border-border bg-sun p-4 text-on-accent shadow-hard-3 lg:px-5", className)}
      style={style}
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id={headingId} className="inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-extrabold uppercase tracking-[0.08em] text-on-accent">
          Rates <ArrowRight className="size-3" aria-hidden="true" />
          <span className="sr-only">to</span> {homeCurrency}
        </h2>
        <div className="flex items-center gap-1">
          {shownNote ? <p className="text-xs font-semibold text-on-accent-muted">{shownNote}</p> : null}
          <RatesRefreshButton
            tripId={tripId}
            homeCurrency={homeCurrency}
            currencies={rates.map((r) => r.currency)}
            onRefreshed={onRefreshed}
          />
        </div>
      </div>
      <ul className="mt-2.5 grid grid-cols-3 gap-2">
        {ordered.map((r) => (
          <li key={r.currency} className="min-w-0">
            <RateCell tripId={tripId} homeCurrency={homeCurrency} entry={r} />
          </li>
        ))}
      </ul>
      <CollapsibleLine>
        {missingLine ? (
          <p key="missing" className="pt-2.5 text-[13px] font-semibold">
            {missingLine}
          </p>
        ) : null}
      </CollapsibleLine>
    </section>
  );
}
