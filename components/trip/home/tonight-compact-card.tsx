import { Bed } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { UsageAnchor } from "@/components/usage/usage-anchor";
import { DayEntryLink, type DayEntryEditor } from "@/components/trip/day-entry-link";
import { StayConfirmation } from "@/components/trip/stay-card";
import { CopyConfirmationButton } from "@/components/trip/home/copy-confirmation-button";
import type { AttachmentView } from "@/components/trip/attachment-list";
import type { DatedTravellingHome } from "@/lib/travelling-home-loader";

export function TonightCompactCard({
  card,
  editor,
  attachments,
  label = "Tonight",
}: {
  card: NonNullable<DatedTravellingHome["tonightCard"]>;
  editor: DayEntryEditor;
  attachments: AttachmentView[];
  label?: string;
}) {
  const entry = editor.accommodations[card.id];
  const body = (
    <>
      <span className="block text-label text-muted-foreground">{label}</span>
      <span className="mt-1 line-clamp-2 break-words text-body font-bold text-foreground" title={card.name}>{card.name}</span>
      <span className="mt-0.5 block text-meta font-semibold text-muted-foreground">{`night ${card.night} of ${card.of}`}</span>
    </>
  );
  return (
    <Card className="flex h-full min-w-0 flex-col gap-1 bg-hue-lilac/15 p-3.5" data-testid="tonight-compact-card">
      {entry ? (
        <DayEntryLink
          target={{ kind: "accommodation", accommodation: entry.accommodation, stopDateRange: entry.stopDateRange }}
          editor={editor}
          attachments={attachments}
          className="block w-full"
        >
          {body}
        </DayEntryLink>
      ) : (
        body
      )}
      {card.confirmation && (
        <div className="flex items-center gap-1 text-meta font-semibold">
          <StayConfirmation value={card.confirmation} />
          <CopyConfirmationButton confirmation={card.confirmation} />
        </div>
      )}
      {card.isCheckInDay && (
        <>
          {card.address && <p className="break-words text-meta font-semibold">{card.address}</p>}
          {card.checkInTime && <p className="text-meta font-semibold">{`Check-in from ${card.checkInTime}`}</p>}
          {card.directionsHref && (
            <Button asChild variant="secondary" size="md" className="min-h-11 self-start">
              <UsageAnchor action="directions-back-tapped" href={card.directionsHref} target="_blank" rel="noopener noreferrer">
                <Bed aria-hidden="true" />
                Directions
              </UsageAnchor>
            </Button>
          )}
        </>
      )}
    </Card>
  );
}
