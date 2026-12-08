import * as React from "react";
import { ArrowRight, Clock, StickyNote } from "lucide-react";
import { cn } from "@/lib/cn";
import { TRANSPORT_MODE_META, durationMinutes, formatDuration } from "@/lib/transport";
import { transportTimeDisplay, shortDate, dayDeltaSuffix } from "@/lib/time-display";
import { endZones } from "@/lib/leg-zones";
import { endpointLabel } from "@/lib/home-base";
import { transportDetailsLine } from "@/lib/transport-details";
import { CostEditor } from "./cost-editor";
import type { CostRow } from "@/server/actions/costs";
import type { NoteView } from "./note-thread";
import type { AttachmentView } from "./attachment-list";
import { CardActionCluster } from "./card-action-cluster";
import { highlightAttrs } from "./card-highlight";
import { BookingStateBadge } from "./booking-state-badge";
import type { TransportCardTransport } from "@/lib/plan-entity-views";

export type { TransportCardTransport };

interface TransportCardProps {
  transport: TransportCardTransport;
  isPending?: boolean;
  onEdit?: (t: TransportCardTransport) => void;
  onDelete?: (id: string) => void;
  /** Costs attached to this transport */
  costs?: CostRow[];
  /** Trip ID (required when costs are provided) */
  tripId?: string;
  /** Trip's home currency */
  homeCurrency?: string;
  /** Trip's home base name — displayed for home-flagged endpoints */
  homeBaseName?: string | null;
  /** Trip's Home base IANA timezone — a Home end's times read in this zone */
  homeTimezone?: string | null;
  /** Notes attached to this transport */
  notes?: NoteView[];
  /** Current authenticated user's ID (required for notes) */
  currentUserId?: string;
  /** Attachments for this transport */
  attachments?: AttachmentView[];
  /** The Plan this transport's costs belong to — `null`/absent is the real plan */
  forkId?: string | null;
  /** Booking import: field keys to mark as uncertain (components/trip/card-highlight.ts). */
  highlight?: readonly string[];
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function TransportCard({
  transport: t,
  isPending = false,
  onEdit,
  onDelete,
  costs,
  tripId,
  homeCurrency,
  homeBaseName,
  homeTimezone,
  notes,
  currentUserId,
  attachments,
  forkId,
  highlight,
}: TransportCardProps) {
  const meta = TRANSPORT_MODE_META[t.mode];
  const detailsLine = transportDetailsLine(t.mode, t);
  const Icon = meta.icon;

  const fromLabel = t.depIsHome ? (homeBaseName ?? "Home") : endpointLabel(t.fromStopName, t.depPlace);
  const toLabel = t.arrIsHome ? (homeBaseName ?? "Home") : endpointLabel(t.toStopName, t.arrPlace);

  const { fromTimezone, toTimezone } = endZones(
    { ...t, fromStopId: "from", toStopId: "to" },
    (end) => (end === "from" ? t.fromStopTimezone : t.toStopTimezone),
  );
  const td = transportTimeDisplay({
    depAt: t.depAt, arrAt: t.arrAt, fromTimezone, toTimezone,
    depIsHome: t.depIsHome, arrIsHome: t.arrIsHome, homeTimezone,
  });

  const mins = durationMinutes(t.depAt, t.arrAt);
  const duration = mins !== null ? formatDuration(mins) : null;

  return (
    <div
      className={cn(
        "flex flex-col gap-2.5 rounded-xl border-[1.5px] border-dashed border-border bg-card px-4 py-3 shadow-hard-2 transition-shadow hover:shadow-hard-3",
        isPending && "opacity-60 pointer-events-none",
      )}
    >
      {/* Top row: mode icon + from→to title + controls */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          {/* Tinted mode-icon square */}
          <span
            className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10"
            aria-hidden="true"
          >
            <Icon className="size-5 text-primary" />
          </span>

          {/* Text block: From → To heading + mode subline */}
          <div className="flex min-w-0 flex-col gap-0.5">
            {/* Primary heading: From → To (or mode label when no places) */}
            {(fromLabel || toLabel) ? (
              <div
                className="flex flex-wrap items-center gap-1 text-body font-semibold text-foreground"
                data-testid="transport-heading"
              >
                {fromLabel && <span {...highlightAttrs(highlight, "depPlace")}>{fromLabel}</span>}
                {fromLabel && toLabel && (
                  <ArrowRight className="size-3.5 shrink-0" aria-hidden="true" />
                )}
                {toLabel && <span {...highlightAttrs(highlight, "arrPlace")}>{toLabel}</span>}
              </div>
            ) : (
              <div
                className="text-body font-semibold text-foreground"
                data-testid="transport-heading"
              >
                {meta.label}
              </div>
            )}

            {/* Subline: mode · reference */}
            <div
              className="flex flex-wrap items-center gap-1 text-meta text-muted-foreground"
              data-testid="transport-subline"
            >
              {(fromLabel || toLabel) && <span {...highlightAttrs(highlight, "mode")}>{meta.label}</span>}
              {detailsLine && (
                <>
                  {(fromLabel || toLabel) && <span aria-hidden="true">·</span>}
                  <span {...highlightAttrs(highlight, "details")}>{detailsLine}</span>
                </>
              )}
              {t.reference && (
                <>
                  <span aria-hidden="true">·</span>
                  <span {...highlightAttrs(highlight, "reference", "rounded-full bg-muted px-1.5 py-0.5 font-mono text-muted-foreground")}>
                    {t.reference}
                  </span>
                </>
              )}
              <BookingStateBadge state={t.bookingState} bookBy={t.bookBy} />
            </div>
          </div>
        </div>

        {/* Controls */}
        <CardActionCluster
          tripId={tripId}
          targetType="TRANSPORT"
          targetId={t.id}
          editLabel="Edit Transport"
          deleteLabel="Delete Transport"
          moreLabel="More actions for this transport"
          onEdit={onEdit ? () => onEdit(t) : undefined}
          onDelete={onDelete ? () => onDelete(t.id) : undefined}
          isPending={isPending}
          notes={notes}
          currentUserId={currentUserId}
          attachments={attachments}
        />
      </div>

      {/* Times row */}
      {(td.dep || td.arr || duration || (!duration && t.driveEstimate)) && (
        <div className="flex flex-wrap items-center gap-3 text-meta text-muted-foreground">
          {td.dep && (
            <span {...highlightAttrs(highlight, "depAt")}>
              <span className="font-semibold text-foreground/70">dep</span>{" "}
              {shortDate(td.dep.dateISO)} {td.dep.time}{" "}
              <abbr title={fromTimezone ?? "Time zone unknown"} className="no-underline text-foreground/60">{td.dep.zone}</abbr>
            </span>
          )}
          {td.arr && (
            <span {...highlightAttrs(highlight, "arrAt")}>
              <span className="font-semibold text-foreground/70">arr</span>{" "}
              {td.arr.time}{" "}
              <abbr title={toTimezone ?? "Time zone unknown"} className="no-underline text-foreground/60">{td.arr.zone}</abbr>
              {dayDeltaSuffix(td.dayDelta)}
            </span>
          )}
          {duration && (
            <div className="flex items-center gap-1">
              <Clock className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{duration}</span>
            </div>
          )}
          {!duration && t.driveEstimate && (
            <div className="flex items-center gap-1" title={t.driveEstimate.estimated ? "Rough offline estimate" : "Travel time from Google"}>
              <Clock className="size-3.5 shrink-0" aria-hidden="true" />
              <span>
                {t.driveEstimate.estimated
                  ? `≈ ${formatDuration(t.driveEstimate.minutes)} · ~${t.driveEstimate.roadKm} km (estimated)`
                  : `${formatDuration(t.driveEstimate.minutes)} · ${t.driveEstimate.roadKm} km`}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Notes */}
      {t.notes && (
        <div className="flex items-start gap-1.5 text-meta text-muted-foreground">
          <StickyNote className="size-3.5 mt-0.5 shrink-0" aria-hidden="true" />
          <p {...highlightAttrs(highlight, "notes", "line-clamp-2")}>{t.notes}</p>
        </div>
      )}

      {/* Costs */}
      {costs !== undefined && tripId && (
        <div className="border-t border-border/40 pt-2">
          <CostEditor
            tripId={tripId}
            ownerType="TRANSPORT"
            ownerId={t.id}
            costs={costs}
            homeCurrency={homeCurrency}
            defaultCurrency={homeCurrency}
            forkId={forkId}
          />
        </div>
      )}
    </div>
  );
}
