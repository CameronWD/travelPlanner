import type { CSSProperties } from "react";
import Link from "next/link";
import type { Route } from "next";
import { ChevronRight } from "lucide-react";
import { TravellerAvatar } from "@/components/ui/traveller-avatar";
import { avatarInput, shareTraveller, type ShareTraveller } from "@/lib/share/share-traveller";
import { polaroidTilt, type ShareStage } from "@/lib/share/view";
import { lastEntryLabel, latestJournalCards, type ShareJournalEntryRow, type ShareJournalPhotoRow } from "@/lib/share/journal-view";
import { formatDayLabel } from "@/lib/dates";
import { cn } from "@/lib/cn";
import { NewCount, NewTag } from "./share-visit";

// ---------------------------------------------------------------------------
// "How it's going" / "How it went" — the Journal section on a Share link
// whose includeJournal dial is on (SHARE.md §8 / ADR 0051 amendment).
// Display name + avatar: the avatar shows the Traveller's photo only when
// the link's showTravellers is on (shareTraveller/avatarInput, gated by the
// `showPhoto` passed into buildJournalDays below); otherwise initials, via
// TravellerAvatar's Radix AvatarFallback — which also covers the photo
// 404-ing (the author left the trip). Photos are served through the
// link-scoped route (app/share/[token]/journal-photo/[id]/route.ts), never
// `/api/attachments/:id`, so a Share link never reaches the session-gated
// route.
// ---------------------------------------------------------------------------

export type { ShareJournalEntryRow, ShareJournalPhotoRow };

export interface JournalPolaroidsProps {
  token: string;
  /** Arrived Trip days (any order) — re-sorted newest first below. */
  dates: string[];
  entries: ShareJournalEntryRow[];
  photos: ShareJournalPhotoRow[];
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
  photoUrl: string | null;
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
  photoUrl: string | null;
  tilt: number;
  createdAt: string;
  anchor: string;
  href: string;
}

/**
 * Pure: shapes raw entry/photo rows into per-day, per-author view models.
 *
 * `entries` and `photos` are trusted to already exclude anything
 * `hiddenFromShares` — that filtering happens in the `where` of the queries
 * in `loadShareJournal` (lib/share/journal.ts), not here (ADR 0051 amendment:
 * "such an entry (note and photo) is never selected for any link" — never
 * selected, not merely never rendered). This function does no hidden-ness
 * filtering of its own.
 *
 * - Newest day first.
 * - A photo with no entry row at all still surfaces its author, same union
 *   `lib/journal-loader.ts`'s `loadTodaysJournal` uses for Today's Journal
 *   on Home.
 * - A day with nothing to show (no entry, no photo) is dropped rather than
 *   rendered empty.
 * - `opts.showPhoto` gates the avatar photo (and focal point) exactly as
 *   `shareTraveller` does — off unless the link's showTravellers dial is on.
 */
export function buildJournalDays(
  token: string,
  dates: string[],
  entries: ShareJournalEntryRow[],
  photos: ShareJournalPhotoRow[],
  opts: { showPhoto: boolean } = { showPhoto: false },
): JournalDayView[] {
  const sortedDates = [...new Set(dates)].sort().reverse();

  const days: JournalDayView[] = [];
  for (const date of sortedDates) {
    const dayEntries: JournalDayEntryView[] = [];
    const seenAuthors = new Set<string>();

    for (const entry of entries) {
      if (entry.date !== date) continue;
      const photo = photos.find((p) => p.targetId === date && p.uploadedById === entry.authorId);
      const author = shareTraveller(entry.author, { token, showPhoto: opts.showPhoto });
      dayEntries.push({
        authorId: entry.authorId,
        authorFirstName: author.firstName,
        author,
        body: entry.body,
        photoUrl: photo ? `/share/${token}/journal-photo/${photo.id}` : null,
        createdAt: photo && photo.createdAt > entry.createdAt ? photo.createdAt : entry.createdAt,
      });
      seenAuthors.add(entry.authorId);
    }

    for (const photo of photos) {
      if (photo.targetId !== date) continue;
      if (seenAuthors.has(photo.uploadedById)) continue;
      const author = shareTraveller(photo.uploadedBy, { token, showPhoto: opts.showPhoto });
      dayEntries.push({
        authorId: photo.uploadedById,
        authorFirstName: author.firstName,
        author,
        body: "",
        photoUrl: `/share/${token}/journal-photo/${photo.id}`,
        createdAt: photo.createdAt,
      });
      seenAuthors.add(photo.uploadedById);
    }

    if (dayEntries.length > 0) {
      days.push({ dateISO: date, entries: dayEntries });
    }
  }
  return days;
}

/** Flattens `buildJournalDays` into one polaroid per entry, newest day first. */
export function buildJournalCards(p: Omit<JournalPolaroidsProps, "now" | "timeZone">): JournalCard[] {
  const days = buildJournalDays(p.token, p.dates, p.entries, p.photos, { showPhoto: p.showTravellers });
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
  stage,
  eager = false,
  compact = false,
}: {
  card: JournalCard;
  stage: ShareStage;
  eager?: boolean;
  compact?: boolean;
}) {
  const { dateISO, place, author, body, photoUrl, tilt } = card;
  const dayLabel = formatDayLabel(dateISO);
  return (
    <article
      data-slot="share-polaroid"
      // A variable, not an inline rotate, so the S9 hover in globals.css can
      // straighten the card.
      style={{ "--tp-tilt": `${tilt}deg` } as CSSProperties}
      className={cn(
        "relative rounded-xl border-2 border-border bg-card shadow-hard-4 [rotate:var(--tp-tilt)]",
        compact && "w-[160px]",
      )}
    >
      <Link
        href={card.href as Route}
        aria-label={`Open ${author.firstName}’s entry for ${dayLabel}`}
        className="block rounded-xl p-[9px] pb-[14px]"
      >
        {photoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photoUrl}
            alt={`Photo from ${author.firstName}`}
            loading={eager ? "eager" : "lazy"}
            decoding="async"
            width={400}
            height={300}
            className={cn(
              "w-full rounded-[5px] border-2 border-border object-cover",
              stage === "after" && !compact ? "aspect-square lg:aspect-[4/3]" : "aspect-[4/3]",
            )}
          />
        )}
        <div className="mt-2 flex items-center gap-1.5">
          <TravellerAvatar traveller={avatarInput(author)} size={24} className="size-[22px]" />
          <span className="sr-only">{author.firstName}</span>
          <p className="min-w-0 truncate text-xs font-extrabold">
            {dayLabel}
            {place ? ` · ${place}` : ""}
          </p>
        </div>
        {body && (
          <p
            className={cn(
              "mt-1 whitespace-pre-wrap font-medium leading-[1.4]",
              compact ? "line-clamp-2" : "line-clamp-3",
              photoUrl || compact ? "text-sm" : "text-base",
            )}
          >
            {body}
          </p>
        )}
      </Link>
      <span className="pointer-events-none absolute right-2 top-2">
        <NewTag createdAt={card.createdAt} />
      </span>
    </article>
  );
}

export function JournalPolaroids({ cards: allCards, ...p }: JournalPolaroidsProps & { cards: JournalCard[] }) {
  if (allCards.length === 0) return null;

  const after = p.stage === "after";
  const cards = after ? allCards : latestJournalCards(allCards);
  const lastEntry = lastEntryLabel(allCards, p.now, p.timeZone);

  return (
    <section aria-labelledby="journal-heading" data-testid="share-journal">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="journal-heading" className="font-display text-2xl font-extrabold tracking-[-0.03em] lg:text-[28px]">
          {after ? "How it went" : "How it’s going"}
        </h2>
        <NewCount createdAts={allCards.map((c) => c.createdAt)} />
      </div>
      {lastEntry && <p className="mt-1 text-sm font-semibold text-muted-foreground">{lastEntry}</p>}
      <ul
        className={cn(
          "mt-3",
          after ? "grid grid-cols-2 gap-3" : "flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2",
          // pt-2: the scroller clips vertically too; leave room for the hover lift (S9).
          "lg:flex lg:snap-x lg:gap-6 lg:overflow-x-auto lg:pb-3 lg:pt-2",
        )}
      >
        {cards.map((card, i) => (
          <li
            key={card.key}
            className={cn(
              !after && "w-[200px] shrink-0 snap-start",
              "lg:w-[250px] lg:shrink-0 lg:snap-start",
              after && i >= 4 && "max-lg:hidden",
            )}
          >
            {/* The journal can sit above the fold on the "after" share page; its first photo is not lazy. */}
            <JournalPolaroidCard card={card} stage={p.stage} eager={i === 0} />
          </li>
        ))}
      </ul>
      <Link
        href={`/share/${p.token}/journey` as Route}
        className="pressable mt-3 inline-flex min-h-11 items-center gap-1 rounded-full border-2 border-border bg-card px-4 text-[13px] font-bold"
      >
        {after ? "See the whole journey" : "See the journey so far"}
        <ChevronRight aria-hidden className="size-4" />
      </Link>
    </section>
  );
}
