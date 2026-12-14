"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BlobImage } from "@/components/outbox/blob-image";
import { OutboxChip, outboxStatusLabel } from "@/components/outbox/outbox-chip";
import { useOutbox } from "@/components/outbox/outbox-context";
import { useOnlineStatus } from "@/components/ui/use-online-status";
import { useAppStale } from "@/components/stale-app/use-app-stale";
import { JournalEditorSheet } from "@/components/trip/journal-editor-sheet";
import { JournalEntryView } from "@/components/trip/journal-entry-view";
import { waitingJournal, type JournalOutboxItem } from "@/lib/outbox/merge-journal";
import { smallPhotoUrl } from "@/lib/attachment-url";
import { travellerName } from "@/lib/traveller";
import { cn } from "@/lib/cn";
import type { TodaysJournalData } from "@/lib/journal-loader";

const PHOTO = "block aspect-square w-full rounded-sm border-2 border-border bg-canvas object-cover";

interface Tile {
  key: string;
  label: string;
  photo: React.ReactNode;
  caption: React.ReactNode;
  onOpen: () => void;
}

function WaitingPhoto({ item }: { item: JournalOutboxItem }) {
  // The stored Blob comes back as a new object on every Outbox reload, and IndexedDB may drop its type.
  const [blob] = React.useState(() =>
    item.photo.small ? new Blob([item.photo.small], { type: "image/webp" }) : new Blob([item.photo.file], { type: item.photo.type }),
  );
  return <BlobImage blob={blob} alt="Your photo" className={PHOTO} />;
}

export function JournalStrip({
  tripId,
  date,
  mine,
  minePhoto,
  others,
}: TodaysJournalData & { tripId: string; date: string }) {
  const { items, pruneSeen } = useOutbox();
  const stale = useAppStale();
  const online = useOnlineStatus();
  const [editing, setEditing] = React.useState(false);
  const [viewing, setViewing] = React.useState<number | null>(null);
  const mineId = mine?.id ?? null;
  const waiting = minePhoto ? null : waitingJournal(items, date, mineId ? [mineId] : []);

  React.useEffect(() => {
    if (mineId) pruneSeen([mineId]);
  }, [mineId, items, pruneSeen]);

  const openEditor = () => setEditing(true);
  const tiles: Tile[] = [];
  if (minePhoto) {
    tiles.push({
      key: "mine",
      label: "Open your photo of the day",
      // eslint-disable-next-line @next/next/no-img-element
      photo: <img src={smallPhotoUrl(minePhoto.url)} alt="Your photo" loading="lazy" decoding="async" className={PHOTO} />,
      caption: <span className="truncate">You</span>,
      onOpen: openEditor,
    });
  } else if (waiting) {
    const status = outboxStatusLabel(waiting, { stale, online });
    tiles.push({
      key: "mine",
      label: status ? `Open your photo of the day, ${status}` : "Open your photo of the day",
      photo: <WaitingPhoto key={waiting.id} item={waiting} />,
      caption: (
        <>
          <span className="truncate">You</span>
          <OutboxChip item={waiting} plain />
        </>
      ),
      onOpen: openEditor,
    });
  }
  others.forEach((entry, i) => {
    const name = travellerName(entry.traveller);
    tiles.push({
      key: entry.traveller.id,
      label: `Open ${name}’s photo of the day`,
      // eslint-disable-next-line @next/next/no-img-element
      photo: <img src={smallPhotoUrl(entry.photo.url)} alt={`Photo from ${name}`} loading="lazy" decoding="async" className={PHOTO} />,
      caption: <span className="truncate">{name}</span>,
      onOpen: () => setViewing(i),
    });
  });

  const viewed = viewing === null ? null : (others[viewing] ?? null);

  return (
    <div className="flex flex-col gap-3">
      {!minePhoto && !waiting ? (
        <button
          type="button"
          onClick={openEditor}
          className="inline-flex min-h-14 items-center justify-center gap-2 rounded-md border-2 border-dashed border-border-soft px-4 text-body font-semibold text-muted-foreground transition-colors hover:border-border hover:text-foreground"
        >
          <Plus className="size-4" aria-hidden="true" />
          Add your photo of the day
        </button>
      ) : null}
      {tiles.length > 0 ? (
        <div data-slot="journal-strip" className="flex flex-nowrap justify-center px-2 pt-1">
          {tiles.map((tile, i) => (
            <div
              key={tile.key}
              data-strip-tile
              className={cn(
                "min-w-0 flex-1 basis-0",
                tiles.length === 1 ? "max-w-[240px]" : "max-w-[150px]",
                i % 2 === 0 ? "-rotate-2" : "rotate-2",
                i > 0 && (tiles.length === 2 ? "-ml-3" : "-ml-8"),
              )}
            >
              <button
                type="button"
                aria-label={tile.label}
                onClick={tile.onOpen}
                className="pressable block w-full rounded-xl border-2 border-border bg-card p-2 pb-2.5 text-left shadow-hard-2"
              >
                {tile.photo}
                <span className="mt-1.5 flex min-w-0 items-center gap-1.5 text-meta font-extrabold text-foreground">{tile.caption}</span>
              </button>
            </div>
          ))}
        </div>
      ) : null}

      <JournalEditorSheet
        open={editing}
        onOpenChange={setEditing}
        tripId={tripId}
        date={date}
        entryId={mineId}
        initialBody={mine?.body ?? ""}
        photo={minePhoto}
        hiddenFromShares={mine?.hiddenFromShares ?? false}
        tilt="right"
        cap={300}
      />
      <Dialog open={viewed !== null} onOpenChange={(open) => !open && setViewing(null)}>
        <DialogContent aria-describedby={undefined} className="sm:max-w-[560px]">
          {viewed ? (
            <>
              <DialogHeader>
                <DialogTitle className="font-display text-page">{travellerName(viewed.traveller)}’s photo of the day</DialogTitle>
              </DialogHeader>
              <JournalEntryView
                body={viewed.body}
                updatedAt={viewed.updatedAt}
                author={viewed.traveller}
                photos={[viewed.photo]}
                framed={false}
                tilt="left"
                cap={300}
                capWithoutNote={360}
              />
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
