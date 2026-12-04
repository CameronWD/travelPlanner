import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { ShareHrefs } from "@/lib/share/ref";
import type { ShareStage } from "@/lib/share/view";

// Spec 2026-12-04 R5: one line at the foot of the page, the same words at every
// stage. Teepee is full (spec 2026-10-01 §G), so the link goes to the waiting
// list, except after a trip with Stops to copy, where it starts from this route.
export function ShareCta({
  stage,
  stopCount,
  hrefs,
}: {
  stage: ShareStage;
  stopCount: number;
  hrefs: ShareHrefs;
}) {
  const href = stage === "after" && stopCount > 0 ? hrefs.useRoute : hrefs.requestAccess;

  return (
    <p
      data-slot="share-cta"
      data-share-cta
      className="rounded-full border-2 border-border bg-sun/40 px-4 py-2.5 text-center text-[14px] font-bold"
    >
      Planned with Teepee.{" "}
      <Link href={href} className="inline-flex items-center gap-0.5 text-coral-text underline underline-offset-2">
        Plan your own trip
        <ArrowRight aria-hidden className="size-3.5" />
      </Link>
    </p>
  );
}

export const SHARE_FOOTER_COPY =
  "View only. Costs, notes and booking references stay private to the people on the trip.";

export function ShareFooter() {
  return (
    <footer className="py-4 text-center text-[13px] font-semibold text-muted-foreground">
      {SHARE_FOOTER_COPY}
    </footer>
  );
}
