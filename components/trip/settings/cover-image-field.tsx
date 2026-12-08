"use client";

import * as React from "react";
import { useTransition } from "react";
import { setTripCover, removeTripCover, setCoverFocal } from "@/server/actions/cover";
import { compressImage, compressCoverSmall, oversizeUploadMessage } from "@/lib/image-compress";
import { Button } from "@/components/ui/button";
import { Field, useFieldControl } from "@/components/ui/field";
import { SM_HIT } from "@/components/ui/touch-target";
import { toast } from "@/components/ui/use-toast";
import { firstErrorMessage } from "@/components/ui/action-failure";
import { ImagePlus } from "lucide-react";

export interface CoverImageFieldProps {
  tripId: string;
  hasCover: boolean;
  /** Trip.coverImageKey — busts the preview's cache when the photo changes. */
  coverVersion?: string | null;
  /** Trip.coverFocalX / coverFocalY — 0–1; null = centre. */
  focalX?: number | null;
  focalY?: number | null;
  /** Trip.coverAspect — width/height; the preview reserves its shape before the photo arrives. */
  aspect?: number | null;
}

// Only a placeholder until the photo loads: 4/3 is the one cover ratio the app already uses (the Home polaroid), and uploads are not cropped so no single ratio is exact.
const COVER_FALLBACK_ASPECT = "4 / 3";

/** The real picker, visually hidden; the Field's label and the Choose photo button both reach it. */
function HiddenCoverInput({
  inputRef,
  onChange,
  disabled,
}: {
  inputRef: React.RefObject<HTMLInputElement | null>;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  disabled: boolean;
}) {
  const fieldProps = useFieldControl();
  return (
    <input
      ref={inputRef}
      {...fieldProps}
      type="file"
      accept="image/*"
      tabIndex={-1}
      className="sr-only"
      onChange={onChange}
      disabled={disabled}
    />
  );
}

export function CoverImageField({ tripId, hasCover, coverVersion, focalX, focalY, aspect }: CoverImageFieldProps) {
  const [isPending, startTransition] = useTransition();
  const [working, setWorking] = React.useState<"upload" | "remove" | "focal" | null>(null);
  // Optimistic marker: moves on click, before the action's revalidation brings the saved point back.
  const [focal, setFocal] = React.useState({ x: focalX ?? 0.5, y: focalY ?? 0.5 });
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = React.useState<string | null>(null);

  // Spec E2: the cover is cropped to fill (object-cover) on the Home tile and
  // the trips list; the focal point says where that crop centres. The
  // preview shows the photo whole at its own aspect, so a click's position in
  // the preview IS its position in the photo.
  function onPickFocal(e: React.MouseEvent<HTMLButtonElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const clamp = (n: number) => Math.min(1, Math.max(0, n));
    const x = clamp((e.clientX - rect.left) / rect.width);
    const y = clamp((e.clientY - rect.top) / rect.height);
    setFocal({ x, y });
    setWorking("focal");
    startTransition(async () => {
      const r = await setCoverFocal(tripId, x, y);
      if (!r.success) toast({ variant: "destructive", title: firstErrorMessage(r, "Couldn’t update the focal point.") });
    });
  }

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setWorking("upload");
    startTransition(async () => {
      const [compressed, small] = await Promise.all([compressImage(file), compressCoverSmall(file)]);
      const oversize = oversizeUploadMessage(compressed);
      if (oversize) {
        toast({ variant: "destructive", title: oversize });
        return;
      }
      const fd = new FormData();
      fd.set("tripId", tripId);
      fd.set("file", compressed);
      if (small) fd.set("fileSmall", small);
      try {
        const r = await setTripCover(fd);
        if (!r.success) toast({ variant: "destructive", title: firstErrorMessage(r, "Couldn’t upload that cover.") });
      } catch {
        // The action reports its own failures; reaching here means the request
        // itself died (network, platform limit) — don't invent a size excuse.
        toast({ variant: "destructive", title: "Couldn’t upload that. Try again." });
      }
    });
  }

  function onRemove() {
    setWorking("remove");
    startTransition(async () => {
      const r = await removeTripCover(tripId);
      if (!r.success) toast({ variant: "destructive", title: firstErrorMessage(r, "Couldn’t remove the cover.") });
    });
  }

  return (
    <Field
      label="Cover photo"
      description="Shown on your trips list and the trip’s home. Leave empty to use the auto route render."
    >
      {/* LA-141: the native control is hidden (its "Choose File No file chosen"
          label clipped mid-word on phones); a house-style button opens it and
          the chosen name shows beneath — the New trip cover step's pattern. */}
      <div className="flex flex-wrap items-center gap-3">
        <HiddenCoverInput inputRef={inputRef} onChange={onFile} disabled={isPending} />
        <Button type="button" variant="secondary" size="sm" className={SM_HIT} onClick={() => inputRef.current?.click()} disabled={isPending} loading={isPending && working === "upload"}>
          <ImagePlus className="size-4" aria-hidden="true" />
          Choose photo
        </Button>
        {hasCover && (
          <Button type="button" variant="ghost" size="sm" className={SM_HIT} onClick={onRemove} disabled={isPending} loading={isPending && working === "remove"}>
            Remove
          </Button>
        )}
      </div>
      {fileName ? (
        <p className="mt-1.5 truncate text-meta font-semibold text-muted-foreground" title={fileName}>
          {isPending ? `Uploading ${fileName}…` : fileName}
        </p>
      ) : null}
      {hasCover && (
        <div className="mt-3">
          <p className="mb-1.5 text-meta font-semibold text-muted-foreground">
            Tap the part of the photo to keep in view when it’s cropped.
          </p>
          <button
            type="button"
            aria-label="Choose the cover photo’s focal point"
            onClick={onPickFocal}
            disabled={isPending}
            className="relative block w-full max-w-xs cursor-crosshair overflow-hidden rounded-md border-2 border-border disabled:cursor-wait"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- member-gated dynamic blob, not statically optimisable */}
            <img
              src={`/api/trips/${tripId}/cover${coverVersion ? `?v=${encodeURIComponent(coverVersion)}` : ""}`}
              alt=""
              className="block h-auto w-full"
              style={{ aspectRatio: `auto ${aspect != null ? `${aspect} / 1` : COVER_FALLBACK_ASPECT}` }}
            />
            <span
              data-testid="cover-focal-marker"
              aria-hidden="true"
              className="pointer-events-none absolute size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-coral shadow-hard-1"
              style={{ left: `${focal.x * 100}%`, top: `${focal.y * 100}%` }}
            />
          </button>
        </div>
      )}
    </Field>
  );
}
