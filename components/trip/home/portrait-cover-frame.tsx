import { TripCoverCard } from "@/components/trip/trip-cover-card";
import { CoverPhotoImage } from "@/components/trips/cover-photo-image";

/**
 * Phone Trip Home, portrait cover (spec 2026-10-05 §I): a small 3:4 frame
 * beside the trip name in the trip layout's header, cropped to fill at the
 * cover's focal point, in place of the full-width band (Sketching and Past
 * only; Planning and Final prep carry the photo in the countdown). Shown
 * below lg (lg:hidden) — from lg the band returns. Not interactive: the band it
 * replaces has no tap action either (CoverArt canEdit=false on Home).
 */
export function PortraitCoverFrame({
  url,
  name,
  focalX,
  focalY,
}: {
  url: string;
  name: string;
  focalX: number | null;
  focalY: number | null;
}) {
  return (
    <div data-testid="portrait-cover" className="shrink-0 lg:hidden">
      <TripCoverCard className="h-32 w-24 rounded-xl">
        <CoverPhotoImage url={url} alt={`${name} cover photo`} focalX={focalX} focalY={focalY} sizes="96px" />
      </TripCoverCard>
    </div>
  );
}
