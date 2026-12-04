import type { ReactNode } from "react";
import { ShareTally, type ShareTallyProps } from "./share-tally";

// Spec 2026-12-04 R5: after the trip the tally sits beside the map on desktop
// and above it on a phone.
export function AfterTallyMap({ tally, map }: { tally: ShareTallyProps; map: ReactNode }) {
  if (!map) return <ShareTally {...tally} />;
  return (
    <div data-slot="after-tally-map" className="grid grid-cols-1 gap-3.5 lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-6">
      <ShareTally {...tally} stacked />
      <div className="min-w-0">{map}</div>
    </div>
  );
}
