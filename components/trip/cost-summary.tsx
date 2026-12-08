import * as React from "react";
import { DollarSign, CheckCircle2 } from "lucide-react";
import { formatMoney, convertMinor } from "@/lib/money/money";
import { cn } from "@/lib/cn";
import { shownCost } from "@/lib/money/cost-row";
import { paysInOwnCurrency } from "@/lib/money/paid-currency";
import { RefundTag } from "@/components/money/refund-tag";
import type { CostRow } from "@/server/actions/costs";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface CostSummaryProps {
  cost: CostRow;
  /** Trip's home currency — shown as converted equivalent when rateToHome exists. */
  homeCurrency?: string;
  className?: string;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/**
 * Compact one-line display of a single Cost row.
 *
 * Shows exactly one current number: the cost amount while unpaid, or the
 * paid amount (emerald, with a checkmark and "paid") once `paidAt` is set.
 * The paid gate is `Boolean(cost.paidAt)` — a stale `paidMinor` on an
 * un-marked cost must never surface. A received Refund comes off the shown
 * amount; the Refund itself rides beside it as a tag. The `≈ home` equivalent is always
 * computed from whichever amount is shown.
 */
export function CostSummary({ cost, homeCurrency, className }: CostSummaryProps) {
  const isPaid = Boolean(cost.paidAt);
  const shown = shownCost(cost);
  const shownMinor = shown.minor;
  const paidInOther = isPaid && cost.paidMinor != null && !paysInOwnCurrency(cost);
  const shownStr = paidInOther
    ? `${formatMoney(cost.costMinor, cost.currency)} · paid ${formatMoney(shown.minor, shown.currency)}`
    : formatMoney(shownMinor, cost.currency);

  // Home-currency equivalent, computed from the shown amount.
  const rate = cost.rateToHome;
  const homeEquivStr =
    !paidInOther &&
    homeCurrency != null &&
    rate != null &&
    cost.currency.toUpperCase() !== homeCurrency.toUpperCase()
      ? formatMoney(
          convertMinor(shownMinor, cost.currency, homeCurrency, rate),
          homeCurrency,
        )
      : null;

  return (
    <div
      className={cn(
        "flex items-center gap-2 text-meta text-muted-foreground",
        className,
      )}
    >
      <DollarSign className="size-3 shrink-0 text-primary/70" aria-hidden="true" />

      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
        <span
          className={cn(
            "flex items-center gap-0.5",
            isPaid ? "text-teal-text" : "font-semibold text-foreground",
          )}
        >
          {isPaid && (
            <CheckCircle2
              className="size-3 shrink-0 text-teal-text"
              aria-label="Paid"
            />
          )}
          {shownStr}
          {isPaid && !paidInOther && <span>paid</span>}
        </span>
        <RefundTag cost={{ ...cost, currency: shown.currency }} />
        {homeEquivStr && (
          <span className="text-muted-foreground/70">
            ≈&nbsp;{homeEquivStr}
          </span>
        )}
      </div>
    </div>
  );
}
