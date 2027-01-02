"use client";

import * as React from "react";
import Link from "next/link";
import { useAppRouter } from "@/components/navigation/use-app-router";
import { NOTHING_CHANGED, toastRefused, toastRejected } from "@/components/ui/action-failure";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { TravellerWaiting } from "@/lib/past-home-loader";
import { tripPath } from "@/lib/trip-path";
import { COPY } from "@/lib/wrapped/copy";
import { wrapTrip } from "@/server/actions/wrapped";

export function WrapPrompt({
  tripId,
  slug,
  nights,
  stops,
  waiting,
}: {
  tripId: string;
  slug: string;
  nights: number;
  stops: number;
  waiting: TravellerWaiting[];
}) {
  const router = useAppRouter();
  const [wrapping, startWrapping] = React.useTransition();
  const yours = waiting.find((w) => w.name === null);

  function wrap() {
    startWrapping(async () => {
      try {
        const result = await wrapTrip(tripId);
        if (result.success) router.push(tripPath(slug, "/wrapped"));
        else toastRefused(result, NOTHING_CHANGED);
      } catch {
        toastRejected();
      }
    });
  }

  return (
    <Card tone="coral" shadow={3} radius="xl" className="flex flex-col p-gutter lg:p-5">
      <h2 className="font-display text-page font-extrabold leading-none">{COPY.wayIn.title}</h2>
      {waiting.length > 0 ? (
        <>
          <p className="mt-2 text-body font-semibold">{COPY.wrap.stillToFinish}</p>
          <ul className="mt-1 text-body font-semibold">
            {waiting.map((w, i) => (
              <li key={i}>{COPY.wrap.personLine(w.name, w.journalDays, w.snacks)}</li>
            ))}
          </ul>
        </>
      ) : (
        <p className="mt-2 text-body font-semibold">{COPY.wrap.allIn(nights, stops)}</p>
      )}
      <div className="mt-4 flex flex-wrap gap-3">
        {yours && (
          <Button asChild>
            <Link prefetch={false} href={tripPath(slug, yours.journalDays > 0 ? "/journal" : "/snacks")}>
              {COPY.wrap.finishYours}
            </Link>
          </Button>
        )}
        <Button variant={yours ? "secondary" : "primary"} onClick={wrap} loading={wrapping}>
          {waiting.length > 0 ? COPY.wrap.asItIs : COPY.wrap.wrapIt}
        </Button>
      </div>
      <p className="mt-3 text-meta font-semibold">{COPY.wrap.family}</p>
    </Card>
  );
}
