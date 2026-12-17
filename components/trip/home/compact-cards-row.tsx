import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";
import type { AttachmentView } from "@/components/trip/attachment-list";
import type { DayEntryEditor } from "@/components/trip/day-entry-link";
import { NextTransportCard } from "@/components/trip/home/next-transport-card";
import { TonightCompactCard } from "@/components/trip/home/tonight-compact-card";

export function CompactCardsRow({
  transportCard,
  stayCard,
  stayLabel,
  editor,
  attachmentsByTarget,
  testId,
}: {
  transportCard: ComponentProps<typeof NextTransportCard>["card"] | null;
  stayCard: ComponentProps<typeof TonightCompactCard>["card"] | null;
  stayLabel?: string;
  editor: DayEntryEditor;
  attachmentsByTarget: Record<string, AttachmentView[]>;
  testId?: string;
}) {
  if (!transportCard && !stayCard) return null;
  return (
    <div className={cn("grid items-stretch gap-3", transportCard && stayCard ? "grid-cols-2" : "grid-cols-1")} data-testid={testId}>
      {transportCard && <NextTransportCard card={transportCard} editor={editor} attachments={attachmentsByTarget[transportCard.id] ?? []} />}
      {stayCard && <TonightCompactCard card={stayCard} editor={editor} attachments={attachmentsByTarget[stayCard.id] ?? []} label={stayLabel} />}
    </div>
  );
}
