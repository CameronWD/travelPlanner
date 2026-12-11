import type { Route } from "next";
import Link from "next/link";
import { formatMoneyAuto } from "@/lib/money/money";
import { Card } from "@/components/ui/card";

export interface SpendSoFarTileProps {
  /** The Money page. */
  href: Route;
  /** The Trip's home currency — every figure is in it. */
  currency: string;
  /** The Travelling Phase's own Spend so far numbers (lib/money/spend-so-far.ts). */
  paidSoFarMinor: number;
  costTotalMinor: number;
  /** Costs in the total: a trip whose Costs are all refunded in full has a zero total but is not empty. */
  recordedCount: number;
  /** paidSoFar − paidEstimate; > 0 = over the estimates on what's been paid. */
  varianceMinor: number;
  tripElapsedPct: number | null;
}

const EYEBROW = "text-label";

/**
 * Desktop Travelling Home "Spend so far" tile (spec D). Sun card, same
 * language as the Planning Trip cost tile: the whole tile links to Money
 * through a stretched link underneath the content. The numbers are the ones
 * the Travelling Phase already computes (buildSpendSoFar) — one group total,
 * never split per person. Totals abbreviate from 1,000 ($4.2k); anything
 * unabbreviated shows 2 decimals ($125.50).
 */
export function SpendSoFarTile({
  href,
  currency,
  paidSoFarMinor,
  costTotalMinor,
  recordedCount,
  varianceMinor,
  tripElapsedPct,
}: SpendSoFarTileProps) {
  const noData = recordedCount === 0;
  const paid = formatMoneyAuto(paidSoFarMinor, currency);

  return (
    <Card tone="sun" radius="xl" shadow={3} className="relative flex text-on-accent">
      <Link
        prefetch={false}
        href={href}
        aria-label={`Spend so far: ${paid} paid. Open Money`}
        className="absolute inset-0 z-0 rounded-[inherit] focus-visible:outline-[3px] focus-visible:-outline-offset-4 focus-visible:outline-ring"
      />
      <div className="pointer-events-none relative z-10 flex min-h-0 flex-1 flex-col px-6 py-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className={EYEBROW}>Spend so far</h2>
        </div>
        <p className="mt-1.5 font-display text-display font-extrabold leading-none tracking-[-0.02em] tabular-nums">
          {paid}
        </p>
        {noData ? (
          <Link
            prefetch={false}
            href={href}
            className="pointer-events-auto relative z-10 mt-3 inline-flex min-h-11 items-center self-start text-body font-bold underline underline-offset-2"
          >
            Add your first cost
          </Link>
        ) : (
          <>
            <p className="mt-1 text-body font-semibold">of {formatMoneyAuto(costTotalMinor, currency)} cost</p>
            <div className="mt-4 flex flex-col gap-0.5 border-t-2 border-border pt-3">
              {varianceMinor !== 0 ? (
                <p className="text-body font-bold">
                  {formatMoneyAuto(Math.abs(varianceMinor), currency)} {varianceMinor > 0 ? "over" : "under"}
                </p>
              ) : null}
              {tripElapsedPct != null ? (
                <p className="text-meta text-on-accent-muted">≈{tripElapsedPct}% of the trip elapsed</p>
              ) : null}
            </div>
          </>
        )}
      </div>
    </Card>
  );
}
