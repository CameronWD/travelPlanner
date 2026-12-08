"use client";

import * as React from "react";
import { RefreshCw, Lock, Unlock, AlertCircle, CheckCircle2, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useDialogDirty } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { setManualRate, clearManualRate, refreshRates } from "@/server/actions/rates";
import { cn } from "@/lib/cn";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface RateEntry {
  /** Foreign currency code (not home). */
  currency: string;
  /** Current rate: 1 unit of `currency` = `rate` units of home currency. */
  rate: number | null;
  /** Rate source. */
  source: "manual" | "fetched" | "stale" | "none";
  /** Whether the rate is stale (auto-fetched but possibly outdated). */
  stale: boolean;
}

export interface RatesPanelProps {
  tripId: string;
  homeCurrency: string;
  /** Foreign currencies that appear on this trip's costs, with their current rates. */
  rates: RateEntry[];
}

// ---------------------------------------------------------------------------
// Rate formatting — adaptive precision
// ---------------------------------------------------------------------------

export function formatRate(rate: number): string {
  // For large rates (e.g. VND/IDR ≥ 1000) keep the integer value exact;
  // for smaller rates use 4 sig figs and strip trailing zeros.
  if (rate >= 1000) {
    return Math.round(rate).toString();
  }
  if (rate < 1) {
    return rate.toLocaleString("en-US", { maximumSignificantDigits: 4, useGrouping: false });
  }
  return parseFloat(rate.toPrecision(4)).toString();
}

export function displayRate(
  entry: { currency: string; rate: number },
  home: string,
): { from: string; to: string; figure: string; inverted: boolean } {
  if (Number.isFinite(entry.rate) && entry.rate > 0 && entry.rate < 0.005) {
    return { from: home, to: entry.currency, figure: formatRate(1 / entry.rate), inverted: true };
  }
  return { from: entry.currency, to: home, figure: formatRate(entry.rate), inverted: false };
}

// ---------------------------------------------------------------------------
// Source badge
// ---------------------------------------------------------------------------

// `stale` is kept in the prop type so callers don't need updating, but the
// display logic now relies solely on `source` (which already encodes staleness).
export function SourceBadge({ source }: { source: RateEntry["source"]; stale?: boolean }) {
  if (source === "manual") {
    return (
      <span className="inline-flex items-center gap-1 text-meta font-semibold text-hue-lilac-text">
        <Lock className="size-3" aria-hidden="true" />
        Manual
      </span>
    );
  }
  if (source === "fetched") {
    return (
      <span className="inline-flex items-center gap-1 text-meta font-semibold text-teal-text">
        <CheckCircle2 className="size-3" aria-hidden="true" />
        Live
      </span>
    );
  }
  // Only show "Stale" when the source is explicitly "stale" — not on any
  // other source+stale combination. This prevents a just-fetched rate from
  // being labelled stale if there is any prop mismatch.
  if (source === "stale") {
    return (
      <span className="inline-flex items-center gap-1 text-meta font-semibold text-sun-text">
        <Clock className="size-3" aria-hidden="true" />
        Stale
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-meta font-semibold text-muted-foreground">
      <AlertCircle className="size-3" aria-hidden="true" />
      No rate
    </span>
  );
}

// ---------------------------------------------------------------------------
// Single-rate row
// ---------------------------------------------------------------------------

function RateRow({
  tripId,
  homeCurrency,
  entry,
}: {
  tripId: string;
  homeCurrency: string;
  entry: RateEntry;
}) {
  const [editing, setEditing] = React.useState(false);
  const inverted = entry.rate !== null && displayRate({ currency: entry.currency, rate: entry.rate }, homeCurrency).inverted;
  const initialInput = entry.rate === null ? "" : inverted ? formatRate(1 / entry.rate) : String(entry.rate);
  const [rateInput, setRateInput] = React.useState(initialInput);
  const [editStart, setEditStart] = React.useState(initialInput);
  const [saving, setSaving] = React.useState(false);
  const [clearing, setClearing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  useDialogDirty(editing && rateInput !== editStart);

  async function handleSetManual(e: React.FormEvent) {
    e.preventDefault();
    const parsed = parseFloat(rateInput);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setError("Enter a positive number.");
      return;
    }
    const toStore = inverted ? (entry.rate !== null && rateInput === initialInput ? entry.rate : 1 / parsed) : parsed;
    setSaving(true);
    setError(null);
    try {
      await setManualRate(tripId, entry.currency, homeCurrency, toStore);
      setEditing(false);
    } catch {
      setError("Couldn’t save that rate. Try again.");
    } finally {
      setSaving(false);
    }
  }

  async function handleClearManual() {
    setSaving(true);
    setClearing(true);
    try {
      await clearManualRate(tripId, entry.currency, homeCurrency);
    } finally {
      setSaving(false);
      setClearing(false);
    }
  }

  const shown = entry.rate !== null ? displayRate({ currency: entry.currency, rate: entry.rate }, homeCurrency) : null;

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border/60 px-3 py-2.5 bg-card">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="font-mono text-body font-semibold">
            {shown?.inverted ? `${shown.from}/${shown.to}` : `${entry.currency}/${homeCurrency}`}
          </span>
          <SourceBadge source={entry.source} />
        </div>

        <div className="flex items-center gap-1.5">
          {shown ? (
            <span className="min-w-0 max-w-full truncate font-mono text-body tabular-nums">
              {shown.figure}
            </span>
          ) : (
            <span className="text-meta text-muted-foreground italic">—</span>
          )}

          {/* Manual lock indicator & clear button */}
          {entry.source === "manual" && (
            <Button
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground hover:text-destructive"
              title="Clear manual rate"
              aria-label={`Clear manual rate for ${entry.currency}`}
              onClick={handleClearManual}
              disabled={saving}
              loading={clearing}
            >
              <Unlock className="size-3.5" aria-hidden="true" />
            </Button>
          )}

          {/* Toggle edit form */}
          {!editing && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-meta text-muted-foreground"
              onClick={() => {
                setRateInput(initialInput);
                setEditStart(initialInput);
                setError(null);
                setEditing(true);
              }}
            >
              Set rate
            </Button>
          )}
        </div>
      </div>

      {/* Inline manual rate form */}
      {editing && (
        <form onSubmit={handleSetManual} className="flex flex-col gap-2">
          <Field
            label={inverted ? `1 ${homeCurrency} =` : `1 ${entry.currency} =`}
            error={error ?? undefined}
          >
            <div className="flex items-center gap-2">
              <Input
                type="number"
                inputMode="decimal"
                step="any"
                min="0.000001"
                value={rateInput}
                onChange={(e) => setRateInput(e.target.value)}
                placeholder="0.0000"
                disabled={saving}
                invalid={Boolean(error)}
                className="font-mono text-body"
                aria-label={inverted ? `Exchange rate: 1 ${homeCurrency} to ${entry.currency}` : `Exchange rate: 1 ${entry.currency} to ${homeCurrency}`}
              />
              <span className="text-body text-muted-foreground shrink-0">{inverted ? entry.currency : homeCurrency}</span>
            </div>
          </Field>
          <div className="flex gap-2">
            <Button type="submit" variant="primary" size="sm" loading={saving} className="h-8">
              Lock rate
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8"
              disabled={saving}
              onClick={() => setEditing(false)}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main panel
// ---------------------------------------------------------------------------

/**
 * Shows exchange rates for all foreign currencies on the trip, with the ability
 * to set/clear manual rates and trigger a bulk refresh.
 */
export function RatesPanel({ tripId, homeCurrency, rates }: RatesPanelProps) {
  const [refreshing, setRefreshing] = React.useState(false);

  async function handleRefresh() {
    setRefreshing(true);
    try {
      const foreignCurrencies = rates.map((r) => r.currency);
      await refreshRates(tripId, foreignCurrencies, homeCurrency);
    } finally {
      setRefreshing(false);
    }
  }

  if (rates.length === 0) {
    return (
      <p className="text-body text-muted-foreground">
        No foreign currencies on this trip. All costs are in {homeCurrency}.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-body text-muted-foreground">
          Rates are relative to your home currency ({homeCurrency}).
          Lock a rate manually to freeze it against auto-refresh.
        </p>
        <Button
          variant="outline"
          size="sm"
          className={cn("shrink-0 gap-1.5", refreshing && "opacity-70")}
          onClick={handleRefresh}
          disabled={refreshing}
          aria-busy={refreshing || undefined}
          aria-label="Refresh all rates"
        >
          <RefreshCw className={cn("size-3.5", refreshing && "animate-spin")} aria-hidden="true" />
          Refresh all
        </Button>
      </div>

      <div className="flex flex-col gap-2">
        {rates.map((entry) => (
          <RateRow
            key={entry.currency}
            tripId={tripId}
            homeCurrency={homeCurrency}
            entry={entry}
          />
        ))}
      </div>
    </div>
  );
}
