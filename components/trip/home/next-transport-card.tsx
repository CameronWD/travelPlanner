import { Card } from "@/components/ui/card";
import { DayEntryLink, type DayEntryEditor } from "@/components/trip/day-entry-link";
import type { AttachmentView } from "@/components/trip/attachment-list";
import { Tile, TRANSPORT_TILE_LARGE } from "@/components/trip/timeline-tile";
import { TRANSPORT_MODE_META } from "@/lib/transport";
import type { TransportMode } from "@/lib/enum-values";
import type { DatedTravellingHome } from "@/lib/travelling-home-loader";

export function NextTransportCard({
  card,
  editor,
  attachments,
}: {
  card: NonNullable<DatedTravellingHome["nextTransportCard"]>;
  editor: DayEntryEditor;
  attachments: AttachmentView[];
}) {
  const transport = editor.transports[card.id];
  const meta = TRANSPORT_MODE_META[card.mode as TransportMode];
  const route = `${card.fromLabel} → ${card.toLabel}`;
  const body = (
    <span className="flex min-w-0 items-start gap-2.5">
      <Tile icon={meta.icon} className={TRANSPORT_TILE_LARGE} />
      <span className="min-w-0 flex-1">
        <span className="block text-label text-muted-foreground">
          {card.isTomorrow ? "Tomorrow" : "Next transport"}
          <span className="sr-only">{" · "}</span>
          <span className="sr-only">{meta.label}</span>
        </span>
        <span className="mt-1 block break-words text-body font-bold text-foreground">{card.serviceNumber ? `${card.serviceNumber} · ${route}` : route}</span>
        {card.depTimeLabel && (
          <span className="mt-0.5 block break-words text-meta font-semibold text-muted-foreground">
            {`Departs ${card.depTimeLabel}${card.depZone ? ` ${card.depZone}` : ""}`}
          </span>
        )}
      </span>
    </span>
  );
  return (
    <Card className="h-full min-w-0 p-3.5" data-testid="next-transport-card">
      {transport ? (
        <DayEntryLink target={{ kind: "transport", transport }} editor={editor} attachments={attachments} className="block w-full min-w-0">
          {body}
        </DayEntryLink>
      ) : (
        body
      )}
    </Card>
  );
}
