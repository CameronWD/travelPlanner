// @vitest-environment jsdom
import * as React from "react";
import { render, screen, within } from "@testing-library/react";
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
  byDay: [
    { day: "2026-12-06", opens: 5 },
    { day: "2026-12-08", opens: 2 },
  ],
  byCountry: [
    { key: "AU", opens: 30 },
    { key: null, opens: 11 },
  ],
  byDevice: [
    { key: "phone" as const, opens: 35 },
    { key: "computer" as const, opens: 6 },
  ],
};

const report: ShareVisitsReport = {
  links: [
    { ...linkFigures, shareLinkId: "l1", tripName: "Northvale", label: "Grandparents" },
    { ...linkFigures, shareLinkId: "l2", tripName: "Northvale", label: null, albumOpens: 0, snackOpens: 0, travellerOpens: 0 },
    { ...linkFigures, shareLinkId: "l3", tripId: "t2", tripName: null, label: "Old", albumOpens: 0, snackOpens: 7, travellerOpens: 0 },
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

  it("groups links under their Trip's heading once, and a deleted Trip is A removed Trip", async () => {
    render(<ShareVisits />);
    await screen.findByText("Grandparents");
    expect(screen.getAllByRole("heading", { level: 4 }).map((h) => h.textContent)).toEqual([
      "Northvale",
      "A removed Trip",
      "Before recording began",
    ]);
    expect(screen.getAllByRole("heading", { level: 5 }).map((h) => h.textContent)).toEqual(["Grandparents", "A removed link", "Old"]);
  });

  it("shows the three figures as a description list", async () => {
    render(<ShareVisits />);
    await screen.findByText("Grandparents");
    const [first] = screen.getAllByRole("term").map((t) => t.closest("dl")!);
    const figures = [...first.querySelectorAll("div")].map((d) => [d.querySelector("dd")!.textContent, d.querySelector("dt")!.textContent]);
    expect(figures).toEqual([
      ["41", "opens"],
      ["6", "visitors"],
      ["2", "came back"],
    ]);
  });

  it("draws a bar for every day from the first to the last, with the gap day empty, and lists the days as text", async () => {
    render(<ShareVisits />);
    await screen.findByText("Grandparents");
    const [list] = screen.getAllByRole("list", { name: "Opens per day" });
    expect(within(list).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Sun 6 Dec, 5 opens", "Tue 8 Dec, 2 opens"]);
    expect(screen.getAllByTitle("Mon 7 Dec: 0 opens").length).toBeGreaterThan(0);
    expect(screen.getAllByTitle("Sun 6 Dec: 5 opens").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Sun 6 Dec to Tue 8 Dec").length).toBeGreaterThan(0);
    expect(screen.queryByText("Showing the last 30 days")).toBeNull();
  });

  it("shows two labels from five days up, and a note when only the last 30 days are drawn", async () => {
    const days = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ day: new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10), opens: 1 }));
    listShareVisits.mockResolvedValue({
      links: [{ ...linkFigures, shareLinkId: "l1", tripName: "Northvale", label: "Five", byDay: days(5) }],
      before: null,
    });
    const { unmount } = render(<ShareVisits />);
    await screen.findByText("Five");
    expect(screen.getByText("Sun 1 Nov")).toBeInTheDocument();
    expect(screen.getByText("Thu 5 Nov")).toBeInTheDocument();
    unmount();

    listShareVisits.mockResolvedValue({
      links: [{ ...linkFigures, shareLinkId: "l1", tripName: "Northvale", label: "Long", byDay: days(45) }],
      before: null,
    });
    render(<ShareVisits />);
    await screen.findByText("Long");
    expect(screen.getByText("Showing the last 30 days")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Opens per day" }).children).toHaveLength(45);
    expect(screen.getByText("Mon 16 Nov")).toBeInTheDocument();
  });

  it("gives each country and device a legend with its count", async () => {
    render(<ShareVisits />);
    await screen.findByText("Grandparents");
    const [countries] = screen.getAllByRole("list", { name: "Countries" });
    expect(within(countries).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["AU30", "Unknown11"]);
    const [devices] = screen.getAllByRole("list", { name: "Devices" });
    expect(within(devices).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["phone35", "computer6"]);
  });

  it("puts album, snack board and Traveller opens in one quiet line and leaves out zeros", async () => {
    render(<ShareVisits />);
    await screen.findByText("Grandparents");
    expect(screen.getAllByText("12 album opens, 7 snack board opens, 3 by Travellers")).toHaveLength(1);
    expect(screen.getByText("7 snack board opens")).toBeInTheDocument();
    expect(screen.getByText("10 album opens, 12 snack board opens")).toBeInTheDocument();
  });

  it("says nothing quiet when album, snack board and Traveller opens are all zero", async () => {
    listShareVisits.mockResolvedValue({
      links: [{ ...linkFigures, shareLinkId: "l1", tripName: "Northvale", label: "Quiet", albumOpens: 0, snackOpens: 0, travellerOpens: 0 }],
      before: null,
    });
    render(<ShareVisits />);
    await screen.findByText("Quiet");
    expect(screen.queryByText(/album open|snack board open|by Travellers/)).toBeNull();
  });

  it("shows the backfill as its own dashed card headed Before recording began", async () => {
    render(<ShareVisits />);
    const heading = await screen.findByText("Before recording began");
    expect(screen.getByText("1 Oct to 30 Nov, all links together, from Vercel")).toBeInTheDocument();
    const card = heading.closest("div.border-dashed")!;
    const figures = [...card.querySelectorAll("dl > div")].map((d) => [d.querySelector("dd")!.textContent, d.querySelector("dt")!.textContent]);
    expect(figures).toEqual([
      ["110", "page views"],
      ["30", "visitor days"],
    ]);
    expect(card.querySelector('[aria-label="Opens per day"]')).toBeNull();
  });

  it("uses no middle dots", async () => {
    const { container } = render(<ShareVisits />);
    await screen.findByText("Grandparents");
    expect(container.textContent).not.toContain("·");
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
