import { Cookie } from "lucide-react";
import { cn } from "@/lib/cn";

export const photoFrame = (tile: boolean) =>
  cn(
    "shrink-0 overflow-hidden rounded-md border-2 border-border",
    tile ? "aspect-[4/3] w-full" : "size-16",
  );

export function SnackPhotoPlaceholder({ tile }: { tile: boolean }) {
  return (
    <div
      aria-hidden="true"
      data-snack-photo-placeholder
      className={cn(
        photoFrame(tile),
        "grid place-items-center bg-sun/25 text-sun-text",
      )}
    >
      <Cookie className={tile ? "size-8" : "size-6"} />
    </div>
  );
}
