// @vitest-environment jsdom
import * as React from "react";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const listShareVisits = vi.fn();
vi.mock("@/server/actions/share-visits", () => ({
  get listShareVisits() {
    return listShareVisits;
  },
}));
vi.mock("@/lib/tz", () => ({ deviceTimeZone: () => "Australia/Brisbane" }));

import { ShareVisits } from "./share-visits";
import type { ShareVisitsReport } from "@/lib/share-visits/report";

const linkFigures = {
  tripId: "t1",
  opens: 41,
  visitors: 6,
  returningVisitors: 2,
  albumOpens: 12,
  snackOpens: 7,
  travellerOpens: 3,
  byDay: [{ day: "2026-12-06", opens: 5 }],
  byCountry: [
    { key: "AU", opens: 30 },
    { key: null, opens: 11 },
  ],
  byDevice: [{ key: "phone" as const, opens: 41 }],
};

const report: ShareVisitsReport = {
  links: [
    { ...linkFigures, shareLinkId: "l1", tripName: "Northvale", label: "Grandparents" },
    { ...linkFigures, shareLinkId: "l2", tripName: "Northvale", label: null },
  ],
  before: {
    from: "2026-10-01",
    to: "2026-11-30",
    pageViews: 110,
    albumOpens: 10,
    snackOpens: 12,
    visitorDays: 30,
    byCountry: [{ key: "AU", opens: 100 }],
    byDevice: [{ key: "computer", opens: 100 }],
  },
};

beforeEach(() => {
  listShareVisits.mockReset().mockResolvedValue(report);
});

describe("ShareVisits", () => {
  it("asks for the report in the device's time zone", async () => {
    render(<ShareVisits />);
    await screen.findByText("Grandparents");
    expect(listShareVisits).toHaveBeenCalledWith("Australia/Brisbane");
  });

  it("shows each link's figures, and A removed link when it has no label", async () => {
    render(<ShareVisits />);
    expect(await screen.findByText("Grandparents")).toBeInTheDocument();
    expect(screen.getByText("A removed link")).toBeInTheDocument();
    expect(screen.getAllByText("41 opens · 6 visitors · 2 came back · 12 album opens · 7 snack board opens · 3 by Travellers")).toHaveLength(2);
    expect(screen.getAllByText("Sun 6 Dec · 5")).toHaveLength(2);
    expect(screen.getAllByText("AU 30")).toHaveLength(2);
    expect(screen.getAllByText("phone 41")).toHaveLength(2);
  });

  it("shows the backfill as one row headed Before recording began", async () => {
    render(<ShareVisits />);
    expect(await screen.findByText("Before recording began")).toBeInTheDocument();
    expect(screen.getByText(/all links together, from Vercel/)).toBeInTheDocument();
    expect(screen.getByText("110 page views · 10 album opens · 12 snack board opens · 30 visitor days")).toBeInTheDocument();
  });

  it("says so when no Share link has been opened", async () => {
    listShareVisits.mockResolvedValue({ links: [], before: null });
    render(<ShareVisits />);
    expect(await screen.findByText("No Share link has been opened yet.")).toBeInTheDocument();
  });

  it("says so when the report could not be read", async () => {
    listShareVisits.mockRejectedValue(new Error("down"));
    render(<ShareVisits />);
    expect(await screen.findByText("Couldn’t read Share visits just now.")).toBeInTheDocument();
  });
});
