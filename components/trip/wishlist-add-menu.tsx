"use client";

import * as React from "react";
import { ChevronDown, Globe2, Plus, Type } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { DragSheetContent } from "@/components/plan/drag-sheet-content";
import { useMediaQuery } from "@/components/ui/use-media-query";
import { useReturnFocusAfterPick } from "@/components/ui/use-return-focus";
import { ItemFormDialog, type StopOption } from "./item-form-dialog";
import { AddFromGlobeDialog } from "./add-from-globe-dialog";
import type { MarkerView } from "@/components/globe/types";

export interface WishlistAddMenuProps {
  tripId: string;
  stops: StopOption[];
  tripStartDate?: string | null;
  homeCurrency?: string;
  hasGlobe: boolean;
  globeMarkers: MarkerView[];
  addedMarkerIds: string[];
  suggestedMarkers?: MarkerView[];
  variant?: "primary" | "secondary" | "round";
  className?: string;
}

export function WishlistAddMenu({
  tripId,
  stops,
  tripStartDate,
  homeCurrency,
  hasGlobe,
  globeMarkers,
  addedMarkerIds,
  suggestedMarkers = [],
  variant = "primary",
  className,
}: WishlistAddMenuProps) {
  const [formOpen, setFormOpen] = React.useState(false);
  const [globeOpen, setGlobeOpen] = React.useState(false);
  const [globeFilterIds, setGlobeFilterIds] = React.useState<string[] | null>(null);
  const [sheetOpen, setSheetOpen] = React.useState(false);
  const picked = React.useRef(false);
  const { target: sheetTrigger, arm } = useReturnFocusAfterPick<HTMLButtonElement>();
  const wide = useMediaQuery("(min-width: 768px)");

  const choices = [
    { label: "Type it in", icon: Type, open: () => setFormOpen(true), show: true },
    {
      label: suggestedMarkers.length > 0 ? `From your Globe · ${suggestedMarkers.length} on this route` : "From your Globe",
      icon: Globe2,
      open: () => {
        setGlobeFilterIds(suggestedMarkers.length > 0 ? suggestedMarkers.map((m) => m.id) : null);
        setGlobeOpen(true);
      },
      show: hasGlobe,
    },
  ].filter((c) => c.show);

  const trigger =
    variant === "round" ? (
      <button
        type="button"
        aria-label="Add an idea"
        className={cn("pressable grid size-11 place-items-center rounded-full border-2 border-border bg-foreground text-background shadow-pop shadow-pop-coral", className)}
      >
        <Plus className="size-5" aria-hidden="true" />
      </button>
    ) : (
      <Button type="button" variant={variant} size="md" className={className}>
        <Plus aria-hidden="true" />
        Add an idea
        <ChevronDown aria-hidden="true" />
      </Button>
    );

  const rowClass = "flex min-h-12 w-full items-center gap-3 px-3.5 text-left text-body font-bold";

  return (
    <>
      {wide === false ? (
        <Sheet
          open={sheetOpen}
          onOpenChange={(o) => {
            if (o) picked.current = false;
            setSheetOpen(o);
          }}
        >
          <SheetTrigger asChild ref={sheetTrigger}>{trigger}</SheetTrigger>
          <DragSheetContent
            hideCloseIcon
            onDismiss={() => setSheetOpen(false)}
            onCloseAutoFocus={(e) => {
              if (picked.current) e.preventDefault();
            }}
          >
            <SheetTitle className="font-display text-page leading-none">Add an idea</SheetTitle>
            <div role="group" aria-label="How to add it" className="flex flex-col divide-y-2 divide-muted overflow-hidden rounded-md border-2 border-border bg-card">
              {choices.map(({ label, icon: ChoiceIcon, open }) => (
                <button
                  key={label}
                  type="button"
                  className={rowClass}
                  onClick={() => {
                    picked.current = true;
                    setSheetOpen(false);
                    arm();
                    open();
                  }}
                >
                  <ChoiceIcon className="size-4" aria-hidden="true" />
                  {label}
                </button>
              ))}
            </div>
          </DragSheetContent>
        </Sheet>
      ) : (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {choices.map(({ label, icon: ChoiceIcon, open }) => (
              <DropdownMenuItem key={label} className="min-h-11" onSelect={open}>
                <ChoiceIcon aria-hidden="true" />
                {label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      <ItemFormDialog
        tripId={tripId}
        stops={stops}
        tripStartDate={tripStartDate ?? undefined}
        defaultUnscheduled
        homeCurrency={homeCurrency}
        open={formOpen}
        onOpenChange={setFormOpen}
      />
      {hasGlobe && (
        <AddFromGlobeDialog
          tripId={tripId}
          markers={globeMarkers}
          addedMarkerIds={addedMarkerIds}
          filterToIds={globeFilterIds ?? undefined}
          onShowAll={() => setGlobeFilterIds(null)}
          open={globeOpen}
          onOpenChange={setGlobeOpen}
        />
      )}
    </>
  );
}
