"use client";

import * as React from "react";
import { formatDayLabel, formatDayMonth } from "@/lib/dates";
import { HUE_CLASSES, type Hue } from "@/lib/hues";
import { plural } from "@/lib/plural";
import { MAX_DAY_BARS, countryHues, dayBars, deviceHue } from "@/lib/share-visits/chart";
import type { ShareVisitsBefore, ShareVisitsLinkReport, ShareVisitsReport, Tally } from "@/lib/share-visits/report";
import { deviceTimeZone } from "@/lib/tz";
import { listShareVisits } from "@/server/actions/share-visits";

type Slice = { name: string; opens: number; hue: Hue };

const cardClass = "flex min-w-0 flex-col gap-4 rounded-md border-2 border-border p-4 sm:p-5";

const countrySlices = (tallies: Tally<string | null>[]): Slice[] => {
  const hues = countryHues(tallies);
  return tallies.map((t, i) => ({ name: t.key ?? "Unknown", opens: t.opens, hue: hues[i] }));
};
const deviceSlices = (tallies: Tally<string>[]): Slice[] =>
  tallies.map((t) => ({ name: t.key, opens: t.opens, hue: deviceHue(t.key) }));

function Figures({ items }: { items: { value: number; label: string }[] }) {
  return (
    <dl className="flex flex-wrap gap-x-6 gap-y-3">
      {items.map((item) => (
        <div key={item.label} className="flex min-w-0 flex-col-reverse">
          <dt className="text-meta text-muted-foreground">{item.label}</dt>
          <dd className="text-page font-bold tabular-nums text-foreground">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Strip({ label, listLabel, slices }: { label: string; listLabel: string; slices: Slice[] }) {
  if (slices.length === 0) return null;
  return (
    <div className="flex min-w-0 gap-3">
      <span className="w-12 shrink-0 text-meta text-muted-foreground">{label}</span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div aria-hidden="true" className="flex h-3.5 overflow-hidden rounded-full border-2 border-border">
          {slices.map((s, i) => (
            <span
              key={s.name}
              style={{ flexGrow: s.opens }}
              className={`min-w-0 basis-0 ${HUE_CLASSES[s.hue].fill} ${i > 0 ? "border-l-2 border-border" : ""}`}
            />
          ))}
        </div>
        <ul aria-label={listLabel} className="flex flex-wrap gap-x-4 gap-y-1 text-meta">
          {slices.map((s) => (
            <li key={s.name} className="flex min-w-0 items-center gap-1.5">
              <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${HUE_CLASSES[s.hue].dot}`} />
              <span className="min-w-0 break-words text-foreground">{s.name}</span>
              <b className="font-bold text-foreground">{s.opens}</b>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function DayBars({ byDay }: { byDay: ShareVisitsLinkReport["byDay"] }) {
  const { bars, cut } = dayBars(byDay);
  if (bars.length === 0) return null;
  const first = bars[0];
  const last = bars[bars.length - 1];
  const short = bars.length < 5;
  return (
    <div className="flex w-fit min-w-0 max-w-full flex-col gap-1.5">
      <div aria-hidden="true" className="flex h-14 items-end gap-0.5 overflow-hidden">
        {bars.map((b) => (
          <div
            key={b.day}
            title={`${formatDayLabel(b.day)}: ${plural(b.opens, "open")}`}
            className="flex h-full w-7 min-w-0 shrink items-end"
          >
            {b.opens === 0 ? (
              <span className="h-0.5 w-full bg-border" />
            ) : (
              <span style={{ height: `${b.percent}%` }} className="w-full rounded-t-sm border-2 border-border bg-coral" />
            )}
          </div>
        ))}
      </div>
      <ul aria-label="Opens per day" className="sr-only">
        {byDay.map((d) => (
          <li key={d.day}>{`${formatDayLabel(d.day)}, ${plural(d.opens, "open")}`}</li>
        ))}
      </ul>
      <div aria-hidden="true" className="flex justify-between gap-3 whitespace-nowrap text-caption text-muted-foreground">
        {short ? (
          <span>
            {last === first ? formatDayLabel(first.day) : `${formatDayLabel(first.day)} to ${formatDayLabel(last.day)}`}
          </span>
        ) : (
          <>
            <span>{formatDayLabel(first.day)}</span>
            <span>{formatDayLabel(last.day)}</span>
          </>
        )}
      </div>
      {cut && <p className="text-caption text-muted-foreground">{`Showing the last ${MAX_DAY_BARS} days`}</p>}
    </div>
  );
}

function quietLine(parts: [number, string][]): string | null {
  const shown = parts.filter(([n]) => n > 0).map(([, text]) => text);
  return shown.length > 0 ? shown.join(", ") : null;
}

function Quiet({ text }: { text: string | null }) {
  return text ? <p className="min-w-0 break-words text-meta text-muted-foreground">{text}</p> : null;
}

function LinkCard({ link }: { link: ShareVisitsLinkReport }) {
  const quiet = quietLine([
    [link.albumOpens, plural(link.albumOpens, "album open")],
    [link.snackOpens, plural(link.snackOpens, "snack board open")],
    [link.travellerOpens, `${link.travellerOpens} by Travellers`],
  ]);
  return (
    <div className={`${cardClass} bg-card`}>
      <h5 className={`min-w-0 break-words text-body font-bold ${link.label ? "text-foreground" : "text-muted-foreground"}`}>
        {link.label ?? "A removed link"}
      </h5>
      <Figures
        items={[
          { value: link.opens, label: link.opens === 1 ? "open" : "opens" },
          { value: link.visitors, label: link.visitors === 1 ? "visitor" : "visitors" },
          { value: link.returningVisitors, label: "came back" },
        ]}
      />
      <DayBars byDay={link.byDay} />
      <div className="flex min-w-0 flex-col gap-3">
        <Strip label="Where" listLabel="Countries" slices={countrySlices(link.byCountry)} />
        <Strip label="On" listLabel="Devices" slices={deviceSlices(link.byDevice)} />
      </div>
      <Quiet text={quiet} />
    </div>
  );
}

function BeforeCard({ before }: { before: ShareVisitsBefore }) {
  const range =
    before.from === before.to ? formatDayMonth(before.from) : `${formatDayMonth(before.from)} to ${formatDayMonth(before.to)}`;
  const quiet = quietLine([
    [before.albumOpens, plural(before.albumOpens, "album open")],
    [before.snackOpens, plural(before.snackOpens, "snack board open")],
  ]);
  return (
    <div className={`${cardClass} border-dashed ${HUE_CLASSES.stone.soft} ${HUE_CLASSES.stone.onSoft}`}>
      <div className="flex min-w-0 flex-col">
        <h4 className="min-w-0 break-words text-title font-bold">Before recording began</h4>
        <p className="min-w-0 break-words text-meta text-muted-foreground">{range}, all links together, from Vercel</p>
      </div>
      <Figures
        items={[
          { value: before.pageViews, label: before.pageViews === 1 ? "page view" : "page views" },
          { value: before.visitorDays, label: before.visitorDays === 1 ? "visitor day" : "visitor days" },
        ]}
      />
      <div className="flex min-w-0 flex-col gap-3">
        <Strip label="Where" listLabel="Countries" slices={countrySlices(before.byCountry)} />
        <Strip label="On" listLabel="Devices" slices={deviceSlices(before.byDevice)} />
      </div>
      <Quiet text={quiet} />
    </div>
  );
}

function tripGroups(links: ShareVisitsLinkReport[]) {
  const groups = new Map<string, { tripName: string | null; links: ShareVisitsLinkReport[] }>();
  for (const link of links) {
    const group = groups.get(link.tripId) ?? { tripName: link.tripName, links: [] };
    group.links.push(link);
    groups.set(link.tripId, group);
  }
  return [...groups.entries()];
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
    <div className="flex min-w-0 flex-col gap-6">
      {tripGroups(links).map(([tripId, group]) => (
        <div key={tripId} className="flex min-w-0 flex-col gap-3">
          <h4 className="min-w-0 break-words text-title font-bold text-foreground">{group.tripName ?? "A removed Trip"}</h4>
          {group.links.map((link) => (
            <LinkCard key={link.shareLinkId} link={link} />
          ))}
        </div>
      ))}
      {before && <BeforeCard before={before} />}
    </div>
  );
}
