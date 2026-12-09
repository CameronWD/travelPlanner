import type { CSSProperties } from "react";
import Link from "next/link";
import type { Route } from "next";
import { Camera, ChevronRight } from "lucide-react";
import { TravellerAvatar } from "@/components/ui/traveller-avatar";
import { avatarInput, shareTraveller, type ShareTraveller } from "@/lib/share/share-traveller";
import { polaroidTilt, type ShareStage } from "@/lib/share/view";
import { lastEntryLabel, latestJournalCards, type ShareJournalEntryRow } from "@/lib/share/journal-view";
import { formatDayLabel } from "@/lib/dates";
import { cn } from "@/lib/cn";
import { PolaroidPhoto } from "./polaroid-photo";
import { NewCount, NewTag } from "./share-visit";

// ---------------------------------------------------------------------------
// "How it's going" / "How it went" — the Journal section on a Share link
// whose includeJournal dial is on (SHARE.md §8 / ADR 0051 amendment).
// Display name + avatar: the avatar shows the Traveller's photo only when
// the link's showTravellers is on (shareTraveller/avatarInput, gated by the
// `showPhoto` passed into buildJournalDays below); otherwise initials, via
// TravellerAvatar's Radix AvatarFallback — which also covers the photo
// 404-ing (the author left the trip). Each entry is its photo (ADR 0081),
// served through the link-scoped route
// (app/share/[token]/journal-photo/[id]/route.ts), never
// `/api/attachments/:id`, so a Share link never reaches the session-gated
// route.
// ---------------------------------------------------------------------------

export type { ShareJournalEntryRow };

export interface JournalPolaroidsProps {
  token: string;
  /** Arrived Trip days (any order) — re-sorted newest first below. */
  dates: string[];
  entries: ShareJournalEntryRow[];
  stage: ShareStage;
  stopNameByDate: Record<string, string>;
  showTravellers: boolean;
  now: Date;
  timeZone: string;
}

interface JournalDayEntryView {
  /** Stable React list key — a date's entries are one per author. */
  authorId: string;
  authorFirstName: string;
  author: ShareTraveller;
  body: string;
  photoUrl: string;
  thumbUrl: string;
  createdAt: Date;
}

export interface JournalDayView {
  dateISO: string;
  entries: JournalDayEntryView[];
}

export interface JournalCard {
  key: string;
  dateISO: string;
  place: string | null;
  author: ShareTraveller;
  body: string;
  photoUrl: string;
  thumbUrl: string;
  tilt: number;
  createdAt: string;
  anchor: string;
  href: string;
}

/**
 * Pure: shapes raw entry rows into per-day, per-author view models.
 *
 * `entries` are trusted to already exclude anything `hiddenFromShares` —
 * that filtering happens in the `where` of the query in `loadShareJournal`
 * (lib/share/journal.ts), not here (ADR 0051 amendment: "such an entry (note
 * and photo) is never selected for any link" — never selected, not merely
 * never rendered). This function does no hidden-ness filtering of its own.
 *
 * - Newest day first.
 * - Every entry carries its photo (ADR 0081); `body` is its caption.
 * - A day with no entries is dropped rather than rendered empty.
 * - `opts.showPhoto` gates the avatar photo (and focal point) exactly as
 *   `shareTraveller` does — off unless the link's showTravellers dial is on.
 */
export function buildJournalDays(
  token: string,
  dates: string[],
  entries: ShareJournalEntryRow[],
  opts: { showPhoto: boolean } = { showPhoto: false },
): JournalDayView[] {
  const sortedDates = [...new Set(dates)].sort().reverse();

  const days: JournalDayView[] = [];
  for (const date of sortedDates) {
    const dayEntries: JournalDayEntryView[] = [];
    for (const entry of entries) {
      if (entry.date !== date) continue;
      const author = shareTraveller(entry.author, { token, showPhoto: opts.showPhoto });
      dayEntries.push({
        authorId: entry.authorId,
        authorFirstName: author.firstName,
        author,
        body: entry.body,
        photoUrl: `/share/${token}/journal-photo/${entry.photoId}`,
        thumbUrl: `/share/${token}/journal-photo/${entry.photoId}?size=sm`,
        createdAt: entry.createdAt,
      });
    }
    if (dayEntries.length > 0) {
      days.push({ dateISO: date, entries: dayEntries });
    }
  }
  return days;
}

/** Flattens `buildJournalDays` into one polaroid per entry, newest day first. */
export function buildJournalCards(p: Omit<JournalPolaroidsProps, "now" | "timeZone">): JournalCard[] {
  const days = buildJournalDays(p.token, p.dates, p.entries, { showPhoto: p.showTravellers });
  const cards: JournalCard[] = [];
  for (const day of days) {
    day.entries.forEach((entry, i) => {
      const key = `${day.dateISO}:${entry.authorId}`;
      const anchor = `j-${day.dateISO}-${i + 1}`;
      cards.push({
        key,
        dateISO: day.dateISO,
        place: p.stopNameByDate[day.dateISO] ?? null,
        author: entry.author,
        body: entry.body,
        photoUrl: entry.photoUrl,
        thumbUrl: entry.thumbUrl,
        tilt: polaroidTilt(key),
        createdAt: entry.createdAt.toISOString(),
        anchor,
        href: `/share/${p.token}/journey#${anchor}`,
      });
    });
  }
  return cards;
}

export function JournalPolaroidCard({
  card,
  eager = false,
  compact = false,
  asLink = true,
  fill = false,
  top = false,
}: {
  card: JournalCard;
  eager?: boolean;
  compact?: boolean;
  asLink?: boolean;
  fill?: boolean;
  top?: boolean;
}) {
  const { dateISO, place, author, body, thumbUrl, tilt } = card;
  const dayLabel = formatDayLabel(dateISO);
  const content = (
    <>
      <PolaroidPhoto
        src={thumbUrl}
        alt={`Photo from ${author.firstName}`}
        eager={eager}
        className="aspect-square"
      />
      <div className={fill ? "invisible" : undefined}>
        <div className="mt-2 flex items-center gap-1.5">
          <TravellerAvatar traveller={avatarInput(author)} size={24} className="size-[22px]" />
          <span className="sr-only">{author.firstName}</span>
          <p className="min-w-0 truncate text-meta font-extrabold">
            {dayLabel}
            {place ? ` · ${place}` : ""}
          </p>
        </div>
        {body.trim() ? (
          <p
            className={cn(
              "mt-1 whitespace-pre-wrap text-body font-semibold leading-[1.4]",
              compact ? "line-clamp-2" : top ? "line-clamp-4" : "line-clamp-3",
            )}
          >
            {body}
          </p>
        ) : author.image ? null : (
          <p data-slot="polaroid-shared-by" className="mt-1 truncate text-body font-semibold leading-[1.4] text-muted-foreground">
            Shared by {author.firstName}
          </p>
        )}
      </div>
    </>
  );
  return (
    <article
      data-slot="share-polaroid"
      // A variable, not an inline rotate, so the S9 hover in globals.css can
      // straighten the card.
      style={{ "--tp-tilt": `${tilt}deg` } as CSSProperties}
      className={cn(
        "relative rounded-xl border-2 border-border bg-card shadow-hard-3 [rotate:var(--tp-tilt)]",
        compact && "lg:w-[160px]",
        fill && "h-full overflow-hidden",
      )}
    >
      {asLink ? (
        <Link
          href={card.href as Route}
          aria-label={`Open ${author.firstName}’s entry for ${dayLabel}`}
          className="block rounded-xl p-2 pb-3.5"
        >
          {content}
        </Link>
      ) : (
        <div className={cn("block rounded-xl p-2 pb-3.5", fill && "h-full")}>{content}</div>
      )}
      <span className="pointer-events-none absolute right-2 top-2">
        <NewTag createdAt={card.createdAt} />
      </span>
    </article>
  );
}

export function JournalEmpty() {
  return (
    <section aria-labelledby="journal-heading" data-testid="share-journal-empty">
      <h2 id="journal-heading" className="font-display text-section font-extrabold tracking-[-0.03em] lg:text-page">
        How it’s going
      </h2>
      <div className="mt-3 flex items-center gap-3 rounded-xl border-2 border-dashed border-border bg-card px-4 py-3.5">
        <div aria-hidden className="grid size-11 shrink-0 rotate-[-4deg] place-items-center rounded-md border-2 border-border bg-sun">
          <Camera className="size-5" />
        </div>
        <p className="text-body font-bold">No photos yet. They’ll show up here.</p>
      </div>
    </section>
  );
}

const STRIP_SIZE = 4;

export function JournalPolaroids({ cards: allCards, ...p }: JournalPolaroidsProps & { cards: JournalCard[] }) {
  if (allCards.length === 0) return null;

  const after = p.stage === "after";
  const cards = after ? allCards : latestJournalCards(allCards);
  const lastEntry = lastEntryLabel(allCards, p.now, p.timeZone);
  const pile = latestJournalCards(cards, 3);
  const strip = after ? [] : latestJournalCards(allCards, allCards.length).slice(3, 3 + STRIP_SIZE);
  const stripMore = allCards.length - 3 - strip.length;

  return (
    <section aria-labelledby="journal-heading" data-testid="share-journal">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="journal-heading" className="font-display text-section font-extrabold tracking-[-0.03em] lg:text-page">
          {after ? "How it went" : "How it’s going"}
        </h2>
        <NewCount createdAts={allCards.map((c) => c.createdAt)} />
      </div>
      {lastEntry && <p className="mt-1 text-body font-semibold text-muted-foreground">{lastEntry}</p>}
      {!after && (
        <Link
          href={pile[0].href as Route}
          aria-label="Open the journey at the latest entry"
          data-slot="share-journal-pile"
          className="relative mx-auto mb-6 mt-4 block w-[min(calc(100%-96px),270px)] lg:hidden"
        >
          {pile.map((card, i) => (
            <div
              key={card.key}
              className={cn(
                i === 0 && "relative z-30",
                i === 1 && "absolute inset-0 z-20 -translate-x-9 translate-y-1 -rotate-[8deg]",
                i === 2 && "absolute inset-0 z-10 translate-x-9 translate-y-2 rotate-[8deg]",
              )}
            >
              <JournalPolaroidCard card={i === 0 ? card : { ...card, tilt: 0 }} eager asLink={false} fill={i > 0} top={i === 0} />
            </div>
          ))}
        </Link>
      )}
      {strip.length > 0 && (
        <Link
          href={`/share/${p.token}/journey` as Route}
          aria-label="See more of the journey"
          data-slot="share-journal-strip"
          className="mb-3 grid grid-cols-4 gap-2 lg:hidden"
        >
          {strip.map((card, i) => (
            <div key={card.key} className="relative">
              <PolaroidPhoto src={card.thumbUrl} alt="" eager={false} className="aspect-square" />
              {i === STRIP_SIZE - 1 && stripMore > 0 && (
                <span
                  data-slot="share-journal-strip-more"
                  className="absolute inset-0 grid place-items-center rounded-sm bg-foreground/60 text-body font-extrabold text-background"
                >
                  +{stripMore}
                </span>
              )}
            </div>
          ))}
        </Link>
      )}
      <ul
        className={cn(
          "mt-3",
          after ? "grid grid-cols-2 gap-3" : "max-lg:hidden",
          // pt-2: the scroller clips vertically too; leave room for the hover lift (S9).
          "lg:flex lg:gap-6 lg:pb-3 lg:pt-2",
          after && "lg:snap-x lg:overflow-x-auto",
        )}
      >
        {cards.map((card, i) => (
          <li
            key={card.key}
            className={cn(
              after ? "lg:w-[250px] lg:shrink-0 lg:snap-start" : "lg:min-w-0 lg:max-w-[250px] lg:flex-1",
              after && i >= 4 && "max-lg:hidden",
            )}
          >
            {/* The journal can sit above the fold on the "after" share page; its first photo is not lazy. */}
            <JournalPolaroidCard card={card} eager={i === 0} />
          </li>
        ))}
      </ul>
      <Link
        href={`/share/${p.token}/journey` as Route}
        className="pressable mt-3 inline-flex min-h-11 items-center gap-1 rounded-full border-2 border-border bg-card px-4 text-meta font-bold"
      >
        {after ? "See the whole journey" : "See the journey so far"}
        <ChevronRight aria-hidden className="size-4" />
      </Link>
    </section>
  );
}
