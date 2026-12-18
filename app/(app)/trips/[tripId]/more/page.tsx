import type { Metadata } from "next";
import Link from "next/link";
import { requireTripAccess } from "@/lib/guards";
import { readTripShell } from "@/lib/trip-shell-reads";
import { tripSlugFor } from "@/lib/trip-slug-read";
import { tripPath } from "@/lib/trip-path";
import { Card } from "@/components/ui/card";
import { AnimatedList, AnimatedItem } from "@/components/ui/animated-list";
import { PageHeader } from "@/components/ui/page-header";
import { TripHeaderTrailing } from "@/components/trip/trip-header-trailing";
import { WaitingCount } from "@/components/trip/waiting/waiting-count";
import { FeedbackCard } from "./feedback-card";

export const metadata: Metadata = {
  title: "More",
};

/**
 * The sections the rail has no slot of its own for, after Feedback. Same order as the
 * phone's More sheet (Calendar, then Summary and Reviews, then moreNav
 * without Wishlist), Help last. Hrefs are spelled here rather than read from
 * components/trip/trip-nav.tsx: that is a client module, and none of these
 * routes is plan-scoped.
 */
const SECTIONS = [
  { segment: "calendar", label: "Calendar", description: "Every day at once, as a month or a list" },
  { segment: "summary", label: "Summary", description: "The whole trip at a glance" },
  { segment: "reviews", label: "Reviews", description: "Claude’s check of the plan, and what it found" },
  { segment: "journal", label: "Journal", description: "What happened, day by day" },
  { segment: "snacks", label: "Snacks", description: "What you ate, and what you each made of it" },
  { segment: "checklists", label: "Checklists", description: "Things to tick off before and during" },
  { segment: "files", label: "Files", description: "Tickets, bookings and documents" },
  { segment: "activity", label: "Activity", description: "What everyone’s changed" },
  { segment: "settings", label: "Settings", description: "Travellers, sharing, digests and details" },
  { segment: "help", label: "Help", description: "How to use Teepee" },
] as const;

/** The rail's More entry as a page of section tiles (beta feedback G2). */
export default async function TripMorePage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  await requireTripAccess(tripId);
  const [shell, slug] = await Promise.all([readTripShell(tripId), tripSlugFor(tripId)]);

  return (
    <div className="flex w-full flex-col gap-6 lg:gap-8">
      <PageHeader
        eyebrow={shell?.name}
        title="More"
        trailing={<TripHeaderTrailing tripId={tripId} slug={slug} />}
      />
      {/* Spec H4: staggered entrance for the tiles on mount. */}
      <AnimatedList
        as="ul"
        aria-label="Trip sections"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
        staggerOnMount
      >
        <AnimatedItem as="li" index={0}>
          <FeedbackCard />
        </AnimatedItem>
        {SECTIONS.map((s, i) => (
          <AnimatedItem key={s.segment} as="li" index={i + 1}>
            <Link prefetch={false} href={tripPath(slug, `/${s.segment}`)} className="block h-full rounded-lg">
              <Card interactive className="flex h-full flex-col gap-1 p-4">
                <span className="font-display text-title font-extrabold tracking-[-0.02em]">{s.label}</span>
                <span className="text-meta font-semibold text-muted-foreground">{s.description}</span>
                {s.segment === "journal" || s.segment === "snacks" ? (
                  <WaitingCount kind={s.segment} className="text-meta font-extrabold text-foreground" />
                ) : null}
              </Card>
            </Link>
          </AnimatedItem>
        ))}
      </AnimatedList>
    </div>
  );
}
