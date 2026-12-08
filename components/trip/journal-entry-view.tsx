import { cn } from "@/lib/cn";
import { relativeTime } from "@/lib/relative-time";
import { Card } from "@/components/ui/card";
import { TravellerAvatar } from "@/components/ui/traveller-avatar";
import { travellerName, type TravellerLike } from "@/lib/traveller";
import type * as React from "react";
import { JournalPolaroid } from "@/components/trip/journal-polaroid";
import type { AttachmentView } from "@/components/trip/attachment-list";
import { smallPhotoUrl } from "@/lib/attachment-url";

// ---------------------------------------------------------------------------
// Read-only rendering of one Traveller's journal entry — attribution, their
// own photo(s) (each a polaroid, shown whole, beside the note when there is
// room), and relative time.
// Shared between the day page (other Travellers' entries) and the
// trip-wide Journal page (every entry, every date).
// ---------------------------------------------------------------------------

export interface JournalEntryViewProps {
  body: string;
  updatedAt: Date;
  author: TravellerLike | null;
  /** This author's own Journal photo(s) for the date — normally one (spec
   * K), but a legacy day may still carry several for one author; all are
   * shown, each in its own polaroid. */
  photos?: AttachmentView[];
  /**
   * Kit Card shell (default, day page). Pass `false` when the entry sits
   * inside the Journal page's day Card, so cards don't nest.
   */
  framed?: boolean;
  tilt?: "left" | "right";
  /** Tallest a photo may be, in px. */
  cap?: number;
  /** Tallest a photo may be when the entry has no note; defaults to `cap`. */
  capWithoutNote?: number;
}

export function JournalEntryView({
  body,
  updatedAt,
  author,
  photos = [],
  framed = true,
  tilt = "left",
  cap = 360,
  capWithoutNote = cap,
}: JournalEntryViewProps) {
  const time = (
    <time dateTime={updatedAt.toISOString()} title={updatedAt.toLocaleString()}>
      {relativeTime(updatedAt)}
    </time>
  );

  const byline = author ? (
    <>
      <TravellerAvatar traveller={author} size={24} />
      <span>
        {travellerName(author)} · {time}
      </span>
    </>
  ) : (
    time
  );

  const hasNote = body.trim() !== "";
  const note = (
    <p className="whitespace-pre-wrap break-words text-body font-semibold leading-relaxed text-foreground text-pretty">
      {body}
    </p>
  );

  const polaroid = (photo: AttachmentView, strip: React.ReactNode, photoCap: number, className?: string) => (
    <JournalPolaroid
      key={photo.id}
      src={smallPhotoUrl(photo.url)}
      alt={photo.filename}
      href={photo.url}
      mime={photo.mime}
      linkLabel={`View photo ${photo.filename}`}
      cap={photoCap}
      maxWidth={Math.round(cap * 1.25)}
      tilt={tilt}
      strip={strip}
      className={className}
    />
  );

  let inner: React.ReactNode;
  if (photos.length === 1) {
    inner = (
      <div className="@container min-w-0">
        <div className={cn("flex min-w-0 flex-col items-center gap-3 @[480px]:flex-row", !hasNote && "justify-center")}>
          {polaroid(photos[0], byline, hasNote ? cap : capWithoutNote, hasNote ? "shrink-0 @[480px]:max-w-[55%]" : "shrink-0")}
          {hasNote ? <div className="min-w-0 flex-1">{note}</div> : null}
        </div>
      </div>
    );
  } else if (photos.length > 1) {
    inner = (
      <>
        {hasNote ? note : null}
        <div className="flex flex-wrap items-start justify-center gap-3">
          {photos.map((photo, i) => polaroid(photo, i === 0 ? byline : time, cap))}
        </div>
      </>
    );
  } else {
    inner = (
      <>
        {body ? note : null}
        <div className="mt-2.5 flex items-center gap-2 text-meta font-semibold text-muted-foreground">{byline}</div>
      </>
    );
  }

  if (!framed) return <div>{inner}</div>;

  return <Card className="p-3.5 sm:p-gutter">{inner}</Card>;
}
