"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/cn";

// eslint-disable-next-line no-restricted-syntax -- hero size outside the scale
const HERO_HEADING = "text-[64px]";

/** Empty hero polaroid: dashed inner box reading "+ Cover / photo" (desktop) or "+ Photo" (mobile). Decorative. */
function EmptyPolaroid({ mobile }: { mobile: boolean }) {
  return (
    <div aria-hidden="true" className={cn("shrink-0 border-2 border-border bg-card", mobile ? "w-[86px] rounded-sm p-1 pb-3.5 shadow-hard-1 rotate-[5deg]" : "mr-3 w-[150px] self-center rounded-sm p-2 pb-6 shadow-hard-2 rotate-[4deg]")}>
      <div className="grid aspect-[3/4] place-items-center rounded-sm border-2 border-dashed border-border bg-background text-center text-meta font-bold leading-tight text-foreground">
        {mobile ? "+ Photo" : <>+ Cover<br />photo</>}
      </div>
    </div>
  );
}

export function FirstTripCard({ variant }: { variant: "desktop" | "mobile" }) {
  const mobile = variant === "mobile";
  const router = useRouter();
  const [name, setName] = React.useState("");
  const ready = name.trim().length > 0;

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!ready) return;
    router.push(`/trips/new?name=${encodeURIComponent(name.trim())}&step=2`);
  }

  return (
    <section
      aria-label="First trip"
      className={cn(
        "island relative flex overflow-hidden border-2 border-border bg-coral",
        mobile ? "flex-col rounded-lg p-gutter shadow-hard-2" : "gap-6 rounded-xl p-6 shadow-hard-3",
      )}
    >
      {mobile ? <div className="absolute right-gutter top-gutter"><EmptyPolaroid mobile /></div> : null}
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="self-start whitespace-nowrap shrink-0 rounded-full border-2 border-border bg-card px-2.5 py-1 text-caption font-extrabold tracking-[0.08em]">FIRST TRIP</span>
        <h2 className={cn("font-display font-extrabold leading-[0.9] tracking-[-0.04em]", mobile ? "mt-14 text-display" : `mt-auto ${HERO_HEADING}`)}>
          Where to <br />first?
        </h2>
        <form onSubmit={onSubmit} className={cn("flex", mobile ? "mt-4 flex-col gap-2.5" : "mt-gutter items-center gap-2.5")}>
          <input
            aria-label="Trip name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Name it, e.g. Japan in spring"
            className={cn("h-12 rounded-md border-2 border-border bg-card px-3.5 text-body text-foreground placeholder:text-muted-foreground focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ring", mobile ? "w-full" : "min-w-0 flex-1")}
          />
          <button
            type="submit"
            disabled={!ready}
            className={cn("h-12 shrink-0 whitespace-nowrap rounded-full border-2 border-border bg-primary px-5 text-body font-extrabold text-primary-foreground shadow-pop shadow-pop-sun disabled:opacity-60 disabled:shadow-none", mobile && "w-full")}
          >
            Start planning
          </button>
        </form>
      </div>
      {!mobile ? <EmptyPolaroid mobile={false} /> : null}
    </section>
  );
}
