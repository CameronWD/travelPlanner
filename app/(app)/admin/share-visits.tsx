"use client";

import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { formatDayLabel, formatDayMonth } from "@/lib/dates";
import { plural } from "@/lib/plural";
import type { Tally, ShareVisitsBefore, ShareVisitsLinkReport, ShareVisitsReport } from "@/lib/share-visits/report";
import { deviceTimeZone } from "@/lib/tz";
import { listShareVisits } from "@/server/actions/share-visits";

const badgeClass = "min-w-0 max-w-full whitespace-normal break-words";

function linkSummary(link: ShareVisitsLinkReport): string {
  return [
    plural(link.opens, "open"),
    plural(link.visitors, "visitor"),
    `${link.returningVisitors} came back`,
    plural(link.albumOpens, "album open"),
    plural(link.snackOpens, "snack board open"),
    `${link.travellerOpens} by Travellers`,
  ].join(" · ");
}

function Tallies({ label, tallies, dot }: { label: string; tallies: { text: string; opens: number }[]; dot?: boolean }) {
  if (tallies.length === 0) return null;
  return (
    <ul aria-label={label} className="flex flex-wrap gap-1.5">
      {tallies.map((t) => (
        <li key={t.text} className="min-w-0 max-w-full">
          <Badge variant="secondary" className={badgeClass}>{`${t.text}${dot ? " ·" : ""} ${t.opens}`}</Badge>
        </li>
      ))}
    </ul>
  );
}

const countryTallies = (tallies: Tally<string | null>[]) =>
  tallies.map((t) => ({ text: t.key ?? "Unknown", opens: t.opens }));
const deviceTallies = (tallies: Tally<string>[]) => tallies.map((t) => ({ text: t.key, opens: t.opens }));

function LinkRow({ link }: { link: ShareVisitsLinkReport }) {
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-md border-2 border-border bg-card px-3 py-2">
      <div className="flex min-w-0 flex-col">
        <h4 className="min-w-0 break-words text-body font-semibold text-foreground">
          {link.tripName ?? "A removed Trip"}
        </h4>
        <span className="min-w-0 break-words text-body text-muted-foreground">{link.label ?? "A removed link"}</span>
      </div>
      <p className="min-w-0 break-words text-body text-foreground">{linkSummary(link)}</p>
      <Tallies label="Days" tallies={link.byDay.map((d) => ({ text: formatDayLabel(d.day), opens: d.opens }))} dot />
      <Tallies label="Countries" tallies={countryTallies(link.byCountry)} />
      <Tallies label="Devices" tallies={deviceTallies(link.byDevice)} />
    </div>
  );
}

function BeforeRow({ before }: { before: ShareVisitsBefore }) {
  const range =
    before.from === before.to ? formatDayMonth(before.from) : `${formatDayMonth(before.from)} to ${formatDayMonth(before.to)}`;
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-md border-2 border-border bg-card px-3 py-2">
      <div className="flex min-w-0 flex-col">
        <h4 className="min-w-0 break-words text-body font-semibold text-foreground">Before recording began</h4>
        <span className="min-w-0 break-words text-body text-muted-foreground">
          {range} · all links together, from Vercel
        </span>
      </div>
      <p className="min-w-0 break-words text-body text-foreground">
        {[
          plural(before.pageViews, "page view"),
          plural(before.albumOpens, "album open"),
          plural(before.snackOpens, "snack board open"),
          plural(before.visitorDays, "visitor day"),
        ].join(" · ")}
      </p>
      <Tallies label="Countries" tallies={countryTallies(before.byCountry)} />
      <Tallies label="Devices" tallies={deviceTallies(before.byDevice)} />
    </div>
  );
}

type State = { status: "loading" } | { status: "failed" } | { status: "ready"; report: ShareVisitsReport };

export function ShareVisits() {
  const [state, setState] = React.useState<State>({ status: "loading" });

  React.useEffect(() => {
    let current = true;
    listShareVisits(deviceTimeZone() ?? "UTC").then(
      (report) => current && setState({ status: "ready", report }),
      () => current && setState({ status: "failed" }),
    );
    return () => {
      current = false;
    };
  }, []);

  if (state.status === "loading") return <p className="text-body text-muted-foreground">Loading…</p>;
  if (state.status === "failed") {
    return (
      <p role="status" className="text-body text-destructive">
        Couldn’t read Share visits just now.
      </p>
    );
  }

  const { links, before } = state.report;
  if (links.length === 0 && !before) {
    return <p className="text-body text-muted-foreground">No Share link has been opened yet.</p>;
  }

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {links.map((link) => (
        <LinkRow key={link.shareLinkId} link={link} />
      ))}
      {before && <BeforeRow before={before} />}
    </div>
  );
}
