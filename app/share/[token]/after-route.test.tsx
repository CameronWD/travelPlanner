import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("./viewer-time", () => ({ ViewerArrival: ({ instant }: { instant: string }) => <i data-testid="viewer-arrival">{instant}</i> }));

import { AfterRoute, type AfterRouteStop } from "./after-route";
import type { ShareLegStack } from "./share-leg";
import type { ShareRowModel } from "./share-rows";

const row = (title: string, kind: ShareRowModel["kind"] = "item"): ShareRowModel => ({
  key: title,
  time: "18:00",
  title,
  sub: null,
  kind,
  category: kind === "item" ? "FOOD" : null,
  mode: null,
});
const leg = (label: string): ShareLegStack => ({
  legs: [{ mode: "TRAIN", label, when: "Thu 7 Jan · 10:00", number: null, arrivesAt: null, arrivesLocal: null }],
  changeovers: [],
});

const ROME: AfterRouteStop = {
  id: "rome",
  name: "Rome",
  sortOrder: 0,
  arriveDate: "2027-01-02",
  departDate: "2027-01-07",
  nights: 5,
  summary: "Hotel Roma · 2 plans · Italy",
  legAfter: leg("Train to Milan"),
  days: [
    { dateISO: "2027-01-02", title: "Arrival", rows: [row("Check in, Hotel Roma", "stay")] },
    { dateISO: "2027-01-03", title: null, rows: [row("Colosseum")] },
    { dateISO: "2027-01-04", title: null, rows: [] },
  ],
};
const MILAN: AfterRouteStop = {
  id: "milan",
  name: "Milan",
  sortOrder: 1,
  arriveDate: "2027-01-07",
  departDate: "2027-01-08",
  nights: 1,
  summary: null,
  legAfter: null,
  days: [{ dateISO: "2027-01-07", title: null, rows: [] }],
};

const stopRows = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>("[data-after-stop]")];

describe("AfterRoute: the route as a compact list after the trip (spec 2026-12-04 R5)", () => {
  it("one row per Stop: name, dates and nights said once, no Done", () => {
    const { container } = render(<AfterRoute stops={[ROME, MILAN]} />);
    expect(screen.getByRole("heading", { level: 2, name: "The route" })).toHaveAttribute("id", "route-heading");
    const summaries = stopRows(container).map((r) => r.querySelector("summary")!.textContent);
    expect(summaries).toEqual(["1Rome · 2–7 Jan · 5 nights", "2Milan · 7–8 Jan · 1 night"]);
    expect(container.textContent).not.toMatch(/Done/);
    expect(container.textContent!.split("5 nights")).toHaveLength(2);
    expect(container.textContent!.split("2–7 Jan")).toHaveLength(2);
  });

  it("each Stop is closed and opens to its days, with the summary, the day titles, the rows and the leg after it", async () => {
    const { container } = render(<AfterRoute stops={[ROME, MILAN]} />);
    const rome = stopRows(container)[0].querySelector("details")!;
    expect(rome.open).toBe(false);
    await userEvent.click(within(rome).getByText("Rome"));
    expect(rome.open).toBe(true);
    const inside = within(rome);
    expect(inside.getByText("Hotel Roma · 2 plans · Italy")).toBeInTheDocument();
    expect(inside.getByText("Sat 2 Jan")).toBeInTheDocument();
    expect(inside.getByText("Arrival")).toBeInTheDocument();
    expect(inside.getByText("Check in, Hotel Roma")).toBeInTheDocument();
    expect(inside.getByText("Colosseum")).toBeInTheDocument();
    expect(inside.getByText("Free day")).toBeInTheDocument();
    expect(inside.getAllByTestId("share-day")).toHaveLength(3);
    expect(rome.querySelector("[data-share-leg]")).toHaveTextContent("Train to Milan");
  });

  it("the journey out sits in the first Stop and the journey home in the last", () => {
    const { container } = render(<AfterRoute stops={[ROME, MILAN]} homeOut={leg("Flight to Rome")} homeBack={leg("Flight home")} />);
    const [rome, milan] = stopRows(container);
    expect(rome.querySelectorAll("[data-share-leg]")[0]).toHaveTextContent("Flight to Rome");
    expect(milan.querySelector("[data-share-leg]")).toHaveTextContent("Flight home");
  });

  it("a Stop with no days to open is a plain row, and a Stop with no dates says so", () => {
    const { container } = render(
      <AfterRoute
        stops={[
          { id: "a", name: "Rome", sortOrder: 0, arriveDate: "2027-01-02", departDate: "2027-01-07", nights: 5 },
          { id: "b", name: "Bali", sortOrder: 1, arriveDate: null, departDate: null, nights: 4 },
        ]}
      />,
    );
    expect(container.querySelector("details")).toBeNull();
    expect(stopRows(container).map((r) => r.textContent)).toEqual(["1Rome · 2–7 Jan · 5 nights", "2Bali · Dates to come · 4 nights"]);
  });

  it("rough Stops follow the dated ones, unnumbered and not opening", () => {
    const { container } = render(<AfterRoute stops={[MILAN]} rough={[{ id: "r", name: "Bali", nights: null }]} />);
    const rough = container.querySelector<HTMLElement>("[data-after-rough='r']")!;
    expect(rough.textContent).toBe("Bali · Dates to come");
    expect(rough.querySelector("details")).toBeNull();
  });

  it("a 0-night Stop says its date only", () => {
    const { container } = render(
      <AfterRoute stops={[{ ...MILAN, departDate: "2027-01-07", nights: 0, days: [] }]} />,
    );
    expect(stopRows(container)[0].textContent).toBe("1Milan · 7 Jan");
  });
});
