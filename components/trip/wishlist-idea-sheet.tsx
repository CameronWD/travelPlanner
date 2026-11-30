"use client";

import * as React from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ItemCard, type ItemCardItem } from "./item-card";
import type { CostRow } from "@/server/actions/costs";
import type { NoteView } from "./note-thread";
import type { VoteView } from "./vote-control";

export interface WishlistIdeaSheetProps {
  tripId: string;
  idea: ItemCardItem | null;
  homeCurrency?: string;
  costs?: CostRow[];
  notes: NoteView[];
  votes: VoteView[];
  currentUserId?: string;
  placed: boolean;
  forkId: string | null;
  onClose(): void;
  onEdit(idea: ItemCardItem): void;
  onDelete(ideaId: string): void;
  onSchedule(idea: ItemCardItem): void;
}

export function WishlistIdeaSheet({
  tripId,
  idea,
  homeCurrency,
  costs,
  notes,
  votes,
  currentUserId,
  placed,
  forkId,
  onClose,
  onEdit,
  onDelete,
  onSchedule,
}: WishlistIdeaSheetProps) {
  return (
    <Dialog open={idea !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent aria-describedby={undefined}>
        {idea ? (
          <div className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>{idea.title}</DialogTitle>
            </DialogHeader>
            <ItemCard
              item={idea}
              mode="wishlist"
              expanded
              bare
              placed={placed}
              tripId={tripId}
              homeCurrency={homeCurrency}
              costs={costs}
              notes={notes}
              votes={votes}
              currentUserId={currentUserId}
              forkId={forkId}
              onEdit={(i) => { onClose(); onEdit(i); }}
              onDelete={(id) => { onClose(); onDelete(id); }}
              onSchedule={(i) => { onClose(); onSchedule(i); }}
            />
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
