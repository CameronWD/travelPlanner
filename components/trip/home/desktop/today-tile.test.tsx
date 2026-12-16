import type { Route } from "next";
import { render, screen, within, fireEvent } from "@testing-library/react";

const begin = vi.hoisted(() => vi.fn());
vi.mock("next/link", async () => (await import("@/test/app-link-mock")).nextLinkMock);
vi.mock("@/components/navigation/navigation-pending", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/navigation/navigation-pending")>()),
  useBeginNavigation: () => begin,
}));
import { describe, expect, it, vi } from "vitest";
import { TodayTile } from "./today-tile";

type Props = Parameters<typeof TodayTile>[0];

function renderTile(overrides: Partial<Props> = {}) {
  return render(
    <TodayTile
      dayHref={"/trips/t1/day/2026-12-08" as Route}
      dateISO="2026-12-08"
      dayTitle="Temple day"
      plan={<ol data-testid="plan-list"><li>Uluwatu</li></ol>}
      nextTransport={{ label: "Ferry · Sanur → Nusa Lembongan", depTimeLabel: "09:40", depZone: "WITA" }}
      tonight={{ name: "Kuta pool villa", address: "Jl. Legian 12" }}
      {...overrides}
    />,
  );
}

describe("TodayTile", () => {
  it.each([
    ["CAR", "lucide-car"],
    ["TRAIN", "lucide-train"],
    ["BUS", "lucide-bus"],
    ["FERRY", "lucide-ship"],
    ["FLIGHT", "lucide-plane"],
  ])("shows the %s icon on the Next transport line", (mode, cls) => {
    const { container } = renderTile({ nextTransport: { label: "Leg · A → B", mode } });
    expect(container.querySelector(`svg.${cls}`)).not.toBeNull();
  });

  it("ends where its content ends", () => {
    const { container } = renderTile();
    expect(container.firstElementChild).not.toHaveClass("h-full");
    expect(container.querySelector(".mt-auto")).toBeNull();
  });

  it("renders the What's around slot in the header row only when given one", () => {
    const { unmount } = renderTile();
    expect(screen.queryByTestId("whats-around")).toBeNull();
    unmount();
    renderTile({ whatsAround: <button data-testid="whats-around">What&apos;s around</button> });
    expect(screen.getByRole("heading", { level: 2, name: "Today" }).closest("div")!.parentElement).toContainElement(screen.getByTestId("whats-around"));
  });

  it("renders today's public holiday lines as notes under the date", () => {
    renderTile({ holidays: ["Epiphany (Germany): public holiday, expect closures"] });
    expect(screen.getByRole("note")).toHaveTextContent("Epiphany (Germany): public holiday, expect closures");
  });

  it("is headed by an h2 'Today' with the day label and today's Day title", () => {
    renderTile();
    expect(screen.getByRole("heading", { level: 2, name: "Today" })).toBeInTheDocument();
    expect(screen.getByText("Tue 8 Dec")).toBeInTheDocument();
    expect(screen.getByText("Temple day")).toBeInTheDocument();
  });

  it("shows today's plan, the next Transport and tonight's stay, in that order", () => {
    renderTile();
    const headings = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual(["Today’s plan", "Next transport", "Tonight’s stay"]);
    expect(screen.getByTestId("plan-list")).toBeInTheDocument();
    expect(screen.getByText("Ferry · Sanur → Nusa Lembongan")).toBeInTheDocument();
    expect(screen.getByText("Leaves 09:40 WITA")).toBeInTheDocument();
    expect(screen.getByText("Kuta pool villa")).toBeInTheDocument();
    expect(screen.getByText("Jl. Legian 12")).toBeInTheDocument();
  });

  it("links to the full day view", () => {
    renderTile();
    expect(screen.getByRole("link", { name: /full day view/i })).toHaveAttribute("href", "/trips/t1/day/2026-12-08");
  });

  it("has quiet empty lines when nothing is planned, no Transport is ahead and no stay is booked", () => {
    renderTile({ plan: null, nextTransport: null, tonight: null, dayTitle: null });
    expect(screen.getByText("Nothing planned")).toBeInTheDocument();
    expect(screen.getByText("No more legs booked")).toBeInTheDocument();
    expect(screen.getByText("No stay booked")).toBeInTheDocument();
    expect(screen.queryByText("Temple day")).toBeNull();
  });

  it("never uses 'hotel' or 'event' in its copy", () => {
    const { container } = renderTile({ plan: null, nextTransport: null, tonight: null });
    expect(within(container).queryByText(/hotel|event/i)).toBeNull();
  });
});

describe("TodayTile: Full day view (perf batch 3)", () => {
  it("opens the day through AppLink, so the tap is reported, and does not prefetch it", async () => {
    begin.mockClear();
    renderTile();
    const link = screen.getByRole("link", { name: /Full day view/ });
    expect(link).toHaveAttribute("data-prefetch", "false");
    expect(link.getAttribute("href")).toMatch(/\/day\/\d{4}-\d{2}-\d{2}/);
    fireEvent.click(link);
    expect(begin).toHaveBeenCalledWith(link.getAttribute("href"));
  });
});

describe("TodayTile: Something unplanned", () => {
  it("renders the quick add and the waiting rows", () => {
    renderTile({ unplanned: <button type="button">Something unplanned</button>, waiting: <p>Waiting row</p> });
    expect(screen.getByRole("button", { name: "Something unplanned" })).toBeInTheDocument();
    expect(screen.getByText("Waiting row")).toBeInTheDocument();
  });

  it("still renders the waiting rows when nothing is planned", () => {
    renderTile({ plan: null, waiting: <p>Waiting row</p> });
    expect(screen.getByText("Nothing planned")).toBeInTheDocument();
    expect(screen.getByText("Waiting row")).toBeInTheDocument();
  });

  it("renders neither without them", () => {
    renderTile();
    expect(screen.queryByRole("button", { name: "Something unplanned" })).toBeNull();
  });
});
