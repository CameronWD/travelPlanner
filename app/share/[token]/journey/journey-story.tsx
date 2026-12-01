import type { Route } from "next";
import Link from "next/link";
import { TravellerAvatar } from "@/components/ui/traveller-avatar";
import { avatarInput } from "@/lib/share/share-traveller";
import { groupJourney } from "@/lib/share/journal-view";
import { formatDateRangeCompact, formatDayLabel } from "@/lib/dates";
import type { ShareStage } from "@/lib/share/view";
import type { JournalCard } from "../journal-polaroids";
import { NewTag } from "../share-visit";

export interface JourneyStoryProps {
  token: string;
  stage: ShareStage;
  cards: JournalCard[];
  stops: { id: string; name: string; arriveDate: string; departDate: string }[];
  dayTitles: Record<string, string>;
}

export function JourneyStory({ token, stage, cards, stops, dayTitles }: JourneyStoryProps) {
  const groups = groupJourney(cards, stops);
  const ordered = groups.flatMap((g) => g.days.flatMap((d) => d.cards));
  const newest = ordered[ordered.length - 1];
  const firstPhotoKey = ordered[0]?.key;

  return (
    <div className="mx-auto w-full max-w-[640px]">
      <Link
        href={`/share/${token}` as Route}
        className="inline-block text-sm font-extrabold underline underline-offset-4"
      >
        Back to the trip
      </Link>
      <div className="mt-3 flex items-baseline justify-between gap-3">
        <h1 className="font-display text-3xl font-extrabold tracking-[-0.03em]">
          {stage === "after" ? "The whole journey" : "The journey so far"}
        </h1>
        {cards.length > 1 && (
          <a href={`#${newest.anchor}`} className="shrink-0 text-sm font-extrabold underline underline-offset-4">
            Jump to latest
          </a>
        )}
      </div>

      {cards.length === 0 ? (
        <p className="mt-6 text-base font-semibold text-muted-foreground">Nothing here yet.</p>
      ) : (
        groups.map((group, gi) => (
          <section key={`${group.stopId}:${gi}`} className="mt-8">
            {group.name && (
              <h2 className="font-display text-xl font-extrabold tracking-[-0.02em]">
                {group.name}
                {group.arriveDate && group.departDate && (
                  <span className="ml-2 text-sm font-semibold text-muted-foreground">
                    {formatDateRangeCompact(group.arriveDate, group.departDate)}
                  </span>
                )}
              </h2>
            )}
            {group.days.map((day) => (
              <div key={day.dateISO}>
                <h3
                  id={`day-${day.dateISO}`}
                  className="mt-5 scroll-mt-6 font-display text-base font-extrabold tracking-[-0.01em]"
                >
                  {formatDayLabel(day.dateISO)}
                  {dayTitles[day.dateISO] && (
                    <span className="ml-2 font-semibold text-muted-foreground">{dayTitles[day.dateISO]}</span>
                  )}
                </h3>
                <div className="mt-3 grid grid-cols-1 gap-6 lg:grid-cols-2">
                  {day.cards.map((card) => (
                    <article
                      key={card.key}
                      id={card.anchor}
                      className="scroll-mt-6 rounded-xl border-2 border-border bg-card p-3 shadow-hard-4"
                    >
                      <a
                        href={card.photoUrl}
                        target="_blank"
                        rel="noopener"
                        aria-label={`Open ${card.author.firstName}'s photo full size`}
                        className="mb-3 block"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={card.photoUrl}
                          alt={`Photo from ${card.author.firstName}`}
                          loading={card.key === firstPhotoKey ? "eager" : "lazy"}
                          decoding="async"
                          width={400}
                          height={300}
                          className="w-full rounded-xl border-2 border-border object-cover"
                        />
                      </a>
                      <div className="flex items-center gap-2">
                        <TravellerAvatar traveller={avatarInput(card.author)} size={24} />
                        <p className="min-w-0 text-xs font-extrabold">{card.author.firstName}</p>
                        <NewTag createdAt={card.createdAt} />
                      </div>
                      {card.body && (
                        <p className="mt-2 whitespace-pre-wrap text-base font-medium leading-[1.5]">{card.body}</p>
                      )}
                    </article>
                  ))}
                </div>
              </div>
            ))}
          </section>
        ))
      )}
    </div>
  );
}
