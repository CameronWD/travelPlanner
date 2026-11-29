import { Card } from "@/components/ui/card";
import { DayEntryLink, type DayEntryEditor } from "@/components/trip/day-entry-link";
import type { AttachmentView } from "@/components/trip/attachment-list";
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
  const route = `${card.fromLabel} → ${card.toLabel}`;
  const body = (
    <>
      <span className="block text-label text-muted-foreground">{card.isTomorrow ? "Tomorrow" : "Next transport"}</span>
      <span className="mt-1 block break-words text-sm font-bold text-foreground">{card.serviceNumber ? `${card.serviceNumber} · ${route}` : route}</span>
      {card.depTimeLabel && (
        <span className="mt-0.5 block text-[13px] font-semibold text-muted-foreground">
          {`Departs ${card.depTimeLabel}${card.depZone ? ` ${card.depZone}` : ""}`}
        </span>
      )}
    </>
  );
  return (
    <Card className="min-w-0 p-3.5" data-testid="next-transport-card">
      {transport ? (
        <DayEntryLink target={{ kind: "transport", transport }} editor={editor} attachments={attachments} className="block w-full">
          {body}
        </DayEntryLink>
      ) : (
        body
      )}
    </Card>
  );
}
