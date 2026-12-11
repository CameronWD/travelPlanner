"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { createLazyDialog, usePreloadWhenIdle } from "@/components/ui/lazy-loader";
import { DetailsSheet } from "@/components/trip/details-sheet";
import { isPhoneViewport } from "@/lib/viewport";
import { isConnection } from "@/lib/connections";
import { accommodationDetails, itemDetails, transportDetails } from "@/lib/details-view";
import type { AttachmentView } from "@/components/trip/attachment-list";
import type { DidntDo } from "@/components/trip/didnt-do";
import { enumerateTripDays } from "@/lib/itinerary";
import { formatDayLabel } from "@/lib/dates";
import { todayISOInZone } from "@/lib/tz";
import { tripTodayISO } from "@/lib/trip-today";
import type {
  DayEntryEditor,
  ItemCardItem,
  TransportCardTransport,
  AccommodationCardAccommodation,
} from "@/lib/plan-entity-views";

export type { DayEntryEditor };

const closeByOpenChange = (props: { onOpenChange: (open: boolean) => void }) => props.onOpenChange(false);
const ItemFormDialog = createLazyDialog(() => import("@/components/trip/item-form-dialog").then((m) => m.ItemFormDialog), closeByOpenChange);
const TransportFormDialog = createLazyDialog(() => import("@/components/trip/transport-form-dialog").then((m) => m.TransportFormDialog), closeByOpenChange);
const AccommodationFormDialog = createLazyDialog(() => import("@/components/trip/accommodation-form-dialog").then((m) => m.AccommodationFormDialog), closeByOpenChange);
const LAZY_DIALOGS = [ItemFormDialog, TransportFormDialog, AccommodationFormDialog];

// CONTEXT.md Skipped: "today" is read as setItemSkipped reads it, so the offer and the server agree.
function itemToday(stop: DayEntryEditor["stops"][number] | undefined, editor: DayEntryEditor): string {
  if (stop?.timezone) return todayISOInZone(stop.timezone);
  const stops = editor.stops.map((s, i) => ({ id: s.id, sortOrder: i, arriveDate: s.arriveDate ?? null, departDate: s.departDate ?? null, timezone: s.timezone ?? null }));
  return tripTodayISO(stops, editor.homeTimezone);
}

export function didntDoFor(item: ItemCardItem, editor: DayEntryEditor): DidntDo | undefined {
  if (!item.date || item.surprise?.youAreSurprised) return undefined;
  const stop = editor.stops.find((s) => s.id === item.stopId);
  const today = itemToday(stop, editor);
  const skipped = item.skipped ?? false;
  if (!skipped && item.date > today) return undefined;
  const from = item.date;
  const laterDays =
    stop?.arriveDate && stop.departDate
      ? enumerateTripDays(stop.arriveDate, stop.departDate)
          .filter((iso) => iso > from && iso >= today)
          .map((iso) => ({ iso, label: formatDayLabel(iso) }))
      : [];
  return {
    itemId: item.id,
    itemTitle: item.title,
    date: item.date,
    startTime: item.startTime ?? null,
    endTime: item.endTime ?? null,
    hadStop: item.stopId != null,
    skipped,
    laterDays,
  };
}

export type DayEntryTarget =
  | { kind: "item"; item: ItemCardItem }
  | { kind: "transport"; transport: TransportCardTransport }
  | {
      kind: "accommodation";
      accommodation: AccommodationCardAccommodation;
      stopDateRange: { arriveDate: string; departDate: string };
    };

interface DayEntryLinkProps {
  target: DayEntryTarget;
  editor: DayEntryEditor;
  attachments: AttachmentView[];
  className?: string;
  children: React.ReactNode;
}

/**
 * Makes a Timeline row's title a button. Travelling or Past on a phone it
 * opens the read-only details sheet (Edit one tap further); otherwise it opens
 * the plan editor's edit dialog in place. The day page is always the real
 * plan, so every dialog gets forkId null.
 */
export function DayEntryLink({ target, editor, attachments, className, children }: DayEntryLinkProps) {
  usePreloadWhenIdle(LAZY_DIALOGS);
  const [open, setOpen] = React.useState(false);
  const [sheetOpen, setSheetOpen] = React.useState(false);
  const [formFromSheet, setFormFromSheet] = React.useState(false);
  const ownerId =
    target.kind === "item" ? target.item.id : target.kind === "transport" ? target.transport.id : target.accommodation.id;
  const costs = editor.costsByOwner[ownerId] ?? [];

  // Decided at tap time, not render, so the server and first client render agree.
  const onTap = () => {
    setFormFromSheet(false);
    if (editor.readFirst && isPhoneViewport()) setSheetOpen(true);
    else setOpen(true);
  };
  const view = sheetOpen
    ? target.kind === "item"
      ? itemDetails(target.item, { ...editor, attachments, costs })
      : target.kind === "transport"
        ? transportDetails(target.transport, { ...editor, attachments, costs })
        : accommodationDetails(target.accommodation, { ...editor, attachments, costs })
    : null;

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={onTap}
        className={cn(
          "min-w-0 text-left underline-offset-2 hover:underline focus-visible:underline focus-visible:outline-none",
          className,
        )}
      >
        {children}
      </button>
      {view && (
        <DetailsSheet
          view={view}
          open
          onOpenChange={setSheetOpen}
          onEdit={() => {
            setSheetOpen(false);
            setFormFromSheet(true);
            setOpen(true);
          }}
          mode={editor.localMode ?? null}
          canEdit={!(target.kind === "item" && target.item.surprise?.youAreSurprised)}
          didntDo={target.kind === "item" ? didntDoFor(target.item, editor) : undefined}
        />
      )}
      {open && target.kind === "item" && (
        <ItemFormDialog
          tripId={editor.tripId}
          stops={editor.stops}
          item={target.item}
          open
          onOpenChange={setOpen}
          homeCurrency={editor.homeCurrency}
          costs={costs}
          attachments={attachments}
          forkId={null}
          didntDo={formFromSheet ? undefined : didntDoFor(target.item, editor)}
        />
      )}
      {open && target.kind === "transport" && (
        <TransportFormDialog
          tripId={editor.tripId}
          stops={editor.stops}
          transport={target.transport}
          inConnection={Object.values(editor.transports).some((o) => o.id !== target.transport.id && (isConnection(o, target.transport) || isConnection(target.transport, o)))}
          open
          onOpenChange={setOpen}
          homeCurrency={editor.homeCurrency}
          homeBaseName={editor.homeBaseName}
          homeTimezone={editor.homeTimezone}
          costs={costs}
          attachments={attachments.filter((a) => !a.filedOn)}
          partnerFiles={attachments.filter((a) => a.filedOn)}
          forkId={null}
        />
      )}
      {open && target.kind === "accommodation" && (
        <AccommodationFormDialog
          tripId={editor.tripId}
          stopId={target.accommodation.stopId}
          stopDateRange={target.stopDateRange}
          accommodation={target.accommodation}
          open
          onOpenChange={setOpen}
          homeCurrency={editor.homeCurrency}
          costs={costs}
          attachments={attachments}
          forkId={null}
        />
      )}
    </>
  );
}
