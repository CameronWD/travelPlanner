import { PageHeader } from "@/components/ui/page-header";
import { TripHeaderTrailing } from "@/components/trip/trip-header-trailing";
import { AddCostButton } from "@/components/money/add-cost-button";
import { AddCostFromUrl } from "@/components/money/add-cost-from-url";
import { SplitWithPill } from "@/components/money/split-with-pill";
import type { TravellerLike } from "@/lib/traveller";
import type { OtherCostDefaults } from "@/lib/money/other-cost-defaults";

export interface MoneyHeaderProps {
  tripId: string;
  slug: string;
  tripName: string;
  meta: string;
  members: TravellerLike[];
  homeCurrency: string;
  /** Phase-aware starting values for a new cost (spec 2026-10-06 §K). */
  costDefaults?: OtherCostDefaults;
}

/** Money's PageHeader: eyebrow + "Money" + meta, bell trailing, Split
 * with N and + Add a cost in actions/mobileAction. Also owns `?add=cost`. */
export function MoneyHeader({ tripId, slug, tripName, meta, members, homeCurrency, costDefaults }: MoneyHeaderProps) {
  return (
    <>
      <AddCostFromUrl tripId={tripId} homeCurrency={homeCurrency} defaults={costDefaults} />
      <PageHeader
        eyebrow={tripName}
        title="Money"
        meta={meta}
        trailing={<TripHeaderTrailing tripId={tripId} slug={slug} />}
        actions={
          <>
            <SplitWithPill slug={slug} members={members} />
            <AddCostButton tripId={tripId} homeCurrency={homeCurrency} variant="pill" defaults={costDefaults} />
          </>
        }
        mobileAction={<AddCostButton tripId={tripId} homeCurrency={homeCurrency} variant="round" defaults={costDefaults} />}
      />
    </>
  );
}
