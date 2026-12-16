"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle, useDialogDirty } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { FormError } from "@/components/ui/form-error";
import { PlaceCombobox } from "@/components/ui/place-combobox";
import { useOutbox } from "@/components/outbox/outbox-context";
import { NOT_KEPT_ON_PHONE } from "@/components/snacks/snack-offline";
import { newClientId } from "@/lib/outbox/client-id";
import type { PickedPlace } from "@/lib/picked-place";

const TITLE_MAX = 140;

export interface UnplannedSheetProps {
  tripId: string;
  date: string;
  stopId: string | null;
  rankNear?: { lat: number; lng: number };
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function UnplannedSheet({ open, onOpenChange, ...rest }: UnplannedSheetProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined} className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle className="font-display text-page">Something unplanned</DialogTitle>
        </DialogHeader>
        {/* DialogContent mounts this only while open, so each opening starts empty. */}
        <UnplannedForm {...rest} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function UnplannedForm({ tripId, date, stopId, rankNear, onDone }: Omit<UnplannedSheetProps, "open" | "onOpenChange"> & { onDone: () => void }) {
  const outbox = useOutbox();
  const [text, setText] = React.useState("");
  const [place, setPlace] = React.useState<PickedPlace | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [saving, startSaving] = React.useTransition();
  useDialogDirty({ text });

  // A pick fires onValueChange with its own name just before onPick, so only text that differs from the pick drops it.
  function changeText(next: string) {
    const clipped = next.slice(0, TITLE_MAX);
    setText(clipped);
    setPlace((p) => (p && p.name === clipped ? p : null));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    startSaving(async () => {
      try {
        await outbox.enqueue({
          kind: "unplanned",
          id: newClientId(),
          userId: outbox.userId,
          tripId,
          createdAt: Date.now(),
          status: "waiting",
          error: null,
          attempts: 0,
          nextAttemptAt: 0,
          item: {
            date,
            title: text.trim(),
            stopId,
            place: place ? { address: place.address ?? null, lat: place.lat, lng: place.lng, placeId: place.placeId, countryCode: place.countryCode ?? null } : null,
          },
        });
      } catch {
        return setNotice(NOT_KEPT_ON_PHONE);
      }
      onDone();
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
      <FormError>{notice ?? undefined}</FormError>
      <Field label="What was it?">
        <PlaceCombobox
          kind="venue"
          autoFocus
          value={text}
          onValueChange={changeText}
          onPick={setPlace}
          rankNear={rankNear}
          placeholder="A church, a market, a bar"
          aria-label="What was it?"
        />
      </Field>
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline" className="max-sm:hidden">
            Cancel
          </Button>
        </DialogClose>
        <Button type="submit" variant="primary" size="lg" loading={saving} disabled={saving || !text.trim()}>
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}
