"use client";

import * as React from "react";
import { BookOpen, FileUp, MapPin, Plus, Wand2 } from "lucide-react";
import { Sheet, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { BookingImportSheet } from "@/components/booking-import/booking-import-sheet";
import { DragSheetContent } from "./drag-sheet-content";
import { usePlanBody } from "./plan-body";
import { useReturnFocusAfterPick } from "@/components/ui/use-return-focus";

const ROW = "flex min-h-12 w-full items-center gap-3 px-3.5 text-left text-body font-bold";

export function PlanAddSheet({
  tripId,
  forkId,
  chaptersEnabled,
  aiConfigured,
}: {
  tripId: string;
  forkId?: string | null;
  chaptersEnabled: boolean;
  aiConfigured: boolean;
}) {
  const { actions } = usePlanBody();
  const [open, setOpen] = React.useState(false);
  const [importOpen, setImportOpen] = React.useState(false);
  const picked = React.useRef(false);
  const { target: trigger, arm } = useReturnFocusAfterPick<HTMLButtonElement>();

  function pick(run: () => void) {
    picked.current = true;
    setOpen(false);
    arm();
    run();
  }

  return (
    <>
      <Sheet
        open={open}
        onOpenChange={(o) => {
          if (o) picked.current = false;
          setOpen(o);
        }}
      >
        <SheetTrigger asChild>
          <button
            ref={trigger}
            type="button"
            aria-label="Add to the plan"
            className="pressable grid size-11 place-items-center rounded-full border-2 border-border bg-foreground text-background shadow-pop shadow-pop-coral"
          >
            <Plus className="size-5" aria-hidden="true" />
          </button>
        </SheetTrigger>
        <DragSheetContent
          hideCloseIcon
          onDismiss={() => setOpen(false)}
          onCloseAutoFocus={(e) => {
            if (picked.current) e.preventDefault();
          }}
        >
          <SheetTitle className="font-display text-page leading-none">Add to the plan</SheetTitle>
          <div role="group" aria-label="What to add" className="flex flex-col divide-y-2 divide-muted overflow-hidden rounded-md border-2 border-border bg-card">
            <button type="button" onClick={() => pick(actions.addStop)} className={ROW}>
              <MapPin className="size-4" aria-hidden="true" />
              Add a stop
            </button>
            {aiConfigured && (
              <button type="button" onClick={() => pick(() => setImportOpen(true))} className={ROW}>
                <FileUp className="size-4" aria-hidden="true" />
                Import a booking
              </button>
            )}
            {chaptersEnabled && (
              <>
                <button type="button" onClick={() => pick(actions.newChapter)} className={ROW}>
                  <BookOpen className="size-4" aria-hidden="true" />
                  New Chapter
                </button>
                <button type="button" onClick={() => pick(actions.suggestChapters)} className={ROW}>
                  <Wand2 className="size-4" aria-hidden="true" />
                  Suggest Chapters from countries
                </button>
              </>
            )}
          </div>
        </DragSheetContent>
      </Sheet>
      {aiConfigured && <BookingImportSheet tripId={tripId} forkId={forkId ?? null} open={importOpen} onOpenChange={setImportOpen} />}
    </>
  );
}
