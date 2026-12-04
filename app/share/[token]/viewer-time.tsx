"use client";

import { useEffect, useState } from "react";
import { Moon } from "lucide-react";
import { formatWeekday } from "@/lib/dates";
import { deviceTimeZone, instantToZonedDateISO, instantToZonedTime } from "@/lib/tz";
import { wallClock } from "./wall-clock";
import type { RightNowProps } from "./right-now-card";

// The viewer's zone is known only in the browser, so the viewer's half renders
// nothing on the server and on first client render, then fills in after mount.
// The place's half renders `initial` on the server and on first client render,
// then both halves read the device clock together from mount, ticking on the
// minute. A time that already reads the same in the viewer's zone is not repeated.

function viewerZoneFor(instant: Date, placeLocal: string): string | null {
  const zone = deviceTimeZone();
  return zone && wallClock(instant, zone) !== placeLocal ? zone : null;
}

const asleepAt = (hhmm: string) => {
  const hour = Number(hhmm.slice(0, 2));
  return hour === 23 || hour < 7;
};

export function PlaceTime({ timeZone, initial, localDateISO, placeName, lead, sleepCue }: NonNullable<RightNowProps["clock"]>) {
  const [place, setPlace] = useState({ time: initial, dateISO: localDateISO });
  const [viewer, setViewer] = useState<string | null>(null);

  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | undefined;
    const tick = () => {
      const now = new Date();
      setPlace({ time: instantToZonedTime(now, timeZone), dateISO: instantToZonedDateISO(now, timeZone) });
      const zone = viewerZoneFor(now, wallClock(now, timeZone));
      setViewer(zone ? `${formatWeekday(instantToZonedDateISO(now, zone))} ${instantToZonedTime(now, zone)}` : null);
    };
    tick();
    const timeout = setTimeout(() => {
      tick();
      interval = setInterval(tick, 60_000);
    }, 60_000 - (Date.now() % 60_000));
    return () => {
      clearTimeout(timeout);
      if (interval) clearInterval(interval);
    };
  }, [timeZone]);

  return (
    <span className="tabular-nums">
      <time>
        {lead === "its"
          ? `It’s ${place.time} in ${placeName}`
          : lead === "time"
            ? `${placeName} time ${place.time}`
            : lead === "land"
              ? `${place.time} where they land`
              : lead === "here"
                ? `${place.time} where they are`
                : `${formatWeekday(place.dateISO)} ${place.time} in ${placeName}`}
      </time>
      {viewer && <span>{` · ${viewer} for you`}</span>}
      {sleepCue && asleepAt(place.time) && (
        <span className="ml-2 inline-flex items-center gap-1 whitespace-nowrap text-muted-foreground">
          <Moon aria-hidden className="size-3.5 shrink-0" />
          <span>probably asleep</span>
        </span>
      )}
    </span>
  );
}

const MAX_TIMEOUT = 2_147_483_647;

export function ViewerArrival({ instant: iso, placeLocal }: { instant: string; placeLocal: string }) {
  const [text, setText] = useState<string | null>(null);

  useEffect(() => {
    const instant = new Date(iso);
    const remaining = instant.getTime() - Date.now();
    const show = () => {
      const zone = remaining > 0 ? viewerZoneFor(instant, placeLocal) : null;
      setText(zone ? `arrives ${formatWeekday(instantToZonedDateISO(instant, zone))} ${instantToZonedTime(instant, zone)} your time` : null);
    };
    show();
    if (remaining <= 0) return;
    let timeout: ReturnType<typeof setTimeout>;
    const arm = () => {
      const left = instant.getTime() - Date.now();
      if (left <= 0) setText(null);
      else timeout = setTimeout(arm, Math.min(left, MAX_TIMEOUT));
    };
    timeout = setTimeout(arm, Math.min(remaining, MAX_TIMEOUT));
    return () => clearTimeout(timeout);
  }, [iso, placeLocal]);

  if (!text) return null;
  return <span className="text-[13px] font-medium tabular-nums text-muted-foreground">{text}</span>;
}
