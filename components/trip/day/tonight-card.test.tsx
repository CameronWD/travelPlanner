import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/server/actions/booking-confirmation", () => ({ setNothingToAttach: vi.fn() }));
vi.mock("@/lib/usage/client", () => ({ recordUsageAction: vi.fn() }));
import { TonightCard } from "@/components/trip/day/tonight-card";
vi.mock("next/link", () => ({ useLinkStatus: () => ({ pending: false }), default: ({ href, children, ...r }: { href: string; children: React.ReactNode } & Record<string, unknown>) => <a href={href} {...r}>{children}</a> }));

const tonight = {
  id: "acc1",
  name: "Hôtel Cour du Corbeau",
  nightOf: { night: 3, of: 4 },
  checkOut: "2026-12-14",
  address: "6 Rue des Couples, Strasbourg",
  confirmation: "HX-4471",
  checkInTime: "15:00",
  checkOutTime: "11:00",
  notes: "Door code 1942",
  lat: 48.5795,
  lng: 7.7498,
  attached: false,
};
const bare = { ...tonight, address: null, confirmation: null, checkInTime: null, checkOutTime: null, notes: null, lat: null, lng: null };

function toggle() {
  return screen.getByRole("button", { name: /Hôtel Cour du Corbeau/ });
}

describe("TonightCard (spec 2026-09-29 D1)", () => {
  beforeEach(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      writable: true,
      configurable: true,
    });
  });

  it("collapsed: a toggle button naming the bed, the night and the check-out day — tapping it never navigates", () => {
    render(<TonightCard tripId="t1" tonight={tonight} isLastDay={false} stopId="s1" size="desktop" />);
    expect(screen.getByText("Tonight")).toBeInTheDocument();
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("Night 3 of 4 · check-out Mon 14 Dec")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
    const card = toggle().closest('[data-slot="tonight-card"]') as HTMLElement;
    expect(card.querySelector('[data-slot="stay-band"]')!.textContent).toBe("Tonight");
    expect(card.querySelector('[data-slot="stay-band"]')!.className).toContain("bg-lilac");
    expect(card.querySelector('[data-slot="stay-body"]')!.className).not.toMatch(/bg-lilac(\s|$)/);
    expect(card.className).toContain("bg-background");
    expect(card.querySelector('[data-slot="stay-body"]')!.className).toContain("bg-hue-lilac/15");
  });

  it("collapsed: shows a paperclip, named File attached, when the stay has a file, and none otherwise", () => {
    const { rerender } = render(<TonightCard tripId="t1" tonight={tonight} isLastDay={false} stopId="s1" size="desktop" />);
    expect(toggle().querySelector("svg.lucide-paperclip")).toBeNull();
    expect(toggle()).not.toHaveTextContent("File attached");
    rerender(<TonightCard tripId="t1" tonight={{ ...tonight, attached: true }} isLastDay={false} stopId="s1" size="desktop" />);
    expect(toggle().querySelector("svg.lucide-paperclip")).toHaveAttribute("aria-hidden", "true");
    expect(toggle()).toHaveTextContent("File attached");
  });

  it("the name wraps to two lines instead of being cut to one, and a hover shows it whole", () => {
    render(<TonightCard tripId="t1" tonight={tonight} isLastDay={false} stopId="s1" size="desktop" />);
    const name = screen.getByText(tonight.name);
    expect(name.className).toContain("line-clamp-2");
    expect(name.className).not.toContain("truncate");
    expect(name).toHaveAttribute("title", tonight.name);
  });

  it("expands in place with every detail present and an 'Edit in plan' link to the Stop; tapping again collapses", () => {
    render(<TonightCard tripId="t1" tonight={tonight} isLastDay={false} stopId="s1" size="desktop" />);
    fireEvent.click(toggle());
    expect(toggle()).toHaveAttribute("aria-expanded", "true");
    const panel = document.getElementById(toggle().getAttribute("aria-controls")!) as HTMLElement;
    expect(within(panel).getByRole("link", { name: "6 Rue des Couples, Strasbourg" })).toHaveAttribute(
      "href",
      "https://www.google.com/maps/search/?api=1&query=48.5795%2C7.7498",
    );
    expect(within(panel).getByText("HX-4471").className).toContain("font-mono");
    expect(within(panel).getByText("Check-in 15:00")).toBeInTheDocument();
    expect(within(panel).getByText("Check-out 11:00")).toBeInTheDocument();
    expect(within(panel).getByText("Door code 1942")).toBeInTheDocument();
    expect(within(panel).getByRole("link", { name: "Edit in plan" })).toHaveAttribute("href", "/trips/t1/plan#stop-s1");
    fireEvent.click(toggle());
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("link", { name: "Edit in plan" })).toBeNull();
  });

  it("never shows the missing-confirmation note, even collapsed", () => {
    render(<TonightCard tripId="t1" tonight={bare} isLastDay={false} stopId="s1" size="desktop" />);
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("No booking confirmation attached")).toBeNull();
    expect(screen.queryByRole("button", { name: "No file needed" })).toBeNull();
  });

  it("says nothing about a confirmation when none is needed, and shows the reference in the expanded body", () => {
    render(<TonightCard tripId="t1" tonight={tonight} isLastDay={false} stopId="s1" size="desktop" />);
    expect(screen.queryByText("No booking confirmation attached")).toBeNull();
    expect(screen.queryByText("HX-4471")).toBeNull();
    fireEvent.click(toggle());
    expect(screen.getByText("HX-4471")).toBeInTheDocument();
  });

  it("shows only the details that are present", () => {
    render(<TonightCard tripId="t1" tonight={bare} isLastDay={false} stopId="s1" size="phone" />);
    fireEvent.click(toggle());
    const panel = document.getElementById(toggle().getAttribute("aria-controls")!) as HTMLElement;
    expect(within(panel).queryByText(/Confirmation/)).toBeNull();
    expect(within(panel).queryByText(/Check-in/)).toBeNull();
    expect(within(panel).queryByText(/Check-out/)).toBeNull();
    expect(within(panel).getAllByRole("link")).toHaveLength(1);
    expect(within(panel).getByRole("link", { name: "Edit in plan" })).toBeInTheDocument();
  });

  it("copies the confirmation number to the clipboard", async () => {
    render(<TonightCard tripId="t1" tonight={tonight} isLastDay={false} stopId="s1" size="desktop" />);
    fireEvent.click(toggle());
    fireEvent.click(screen.getByRole("button", { name: "Copy confirmation number" }));
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith("HX-4471");
    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();
  });

  it("a bed with no Stop: 'Edit in plan' goes to the Plan", () => {
    render(<TonightCard tripId="t1" tonight={tonight} isLastDay={false} stopId={null} size="phone" />);
    fireEvent.click(toggle());
    expect(screen.getByRole("link", { name: "Edit in plan" })).toHaveAttribute("href", "/trips/t1/plan");
  });

  it("no bed → 'No bed yet' and an add link to the Plan at that Stop", () => {
    render(<TonightCard tripId="t1" tonight={null} isLastDay={false} stopId="s1" size="desktop" />);
    expect(screen.getByText("No bed yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "+ Add a stay" })).toHaveAttribute("href", "/trips/t1/plan#stop-s1");
  });

  it("hidden on the last day", () => {
    const { container } = render(<TonightCard tripId="t1" tonight={tonight} isLastDay stopId="s1" size="desktop" />);
    expect(container.firstChild).toBeNull();
  });

  describe('variant="top"', () => {
    const hotel = { ...tonight, name: "Hotel X", nightOf: { night: 1, of: 3 } };
    const file = { id: "f1", url: "/files/f1", mime: "application/pdf", filename: "booking.pdf", filedOn: null } as never;

    it("night 1: open at once with the address, check-in, confirmation, Directions and files, and no toggle", () => {
      render(<TonightCard tripId="t1" tonight={hotel} isLastDay={false} stopId="s1" size="phone" variant="top" attachments={[file]} />);
      expect(screen.getByRole("link", { name: "6 Rue des Couples, Strasbourg" })).toHaveAttribute("href", "https://www.google.com/maps/search/?api=1&query=48.5795%2C7.7498");
      expect(screen.getByText("Check-in from 15:00")).toBeInTheDocument();
      expect(screen.getByText("HX-4471")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Copy confirmation number" })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: /Directions/ })).toHaveAttribute("href", expect.stringContaining("https://www.google.com/maps/dir/?api=1&destination=6+Rue+des+Couples%2C+Strasbourg"));
      expect(screen.getByRole("link", { name: /booking\.pdf/ })).toBeInTheDocument();
      expect(document.querySelector("[aria-expanded]")).toBeNull();
    });

    it("a later night: one line, 'Tonight: Hotel X · night 2 of 3', and the details only after it is clicked", () => {
      render(<TonightCard tripId="t1" tonight={{ ...hotel, nightOf: { night: 2, of: 3 } }} isLastDay={false} stopId="s1" size="phone" variant="top" />);
      const line = screen.getByRole("button", { name: "Tonight: Hotel X · night 2 of 3" });
      expect(line).toHaveAttribute("aria-expanded", "false");
      expect(screen.queryByText("6 Rue des Couples, Strasbourg")).toBeNull();
      fireEvent.click(line);
      expect(line).toHaveAttribute("aria-expanded", "true");
      expect(screen.getByText("6 Rue des Couples, Strasbourg")).toBeInTheDocument();
      expect(screen.getByText("HX-4471")).toBeInTheDocument();
      fireEvent.click(line);
      expect(screen.queryByText("6 Rue des Couples, Strasbourg")).toBeNull();
    });

    it("a later night, collapsed, is one line: no Tonight band, the name may truncate, the night count may not", () => {
      render(<TonightCard tripId="t1" tonight={{ ...hotel, nightOf: { night: 2, of: 3 } }} isLastDay={false} stopId="s1" size="phone" variant="top" />);
      expect(document.querySelector('[data-slot="stay-band"]')).toBeNull();
      const name = screen.getByText("Tonight: Hotel X");
      expect(name.className).toContain("truncate");
      const count = screen.getByText("· night 2 of 3");
      expect(count.className).toContain("shrink-0");
      expect(count.className).toContain("whitespace-nowrap");
    });

    it.each([
      ["night 1", 1],
      ["a later night, opened", 2],
    ])("%s: the details run address, check-in, check-out, confirmation, notes, Directions, files, Edit in plan", (_label, night) => {
      const file = { id: "f1", url: "/files/f1", mime: "application/pdf", filename: "booking.pdf", filedOn: null } as never;
      render(<TonightCard tripId="t1" tonight={{ ...hotel, nightOf: { night, of: 3 } }} isLastDay={false} stopId="s1" size="phone" variant="top" attachments={[file]} />);
      if (night > 1) fireEvent.click(screen.getByRole("button", { name: "Tonight: Hotel X · night 2 of 3" }));
      const details = document.querySelector('[data-slot="tonight-details"]') as HTMLElement;
      const text = details.textContent ?? "";
      const order = ["6 Rue des Couples", "Check-in from 15:00", "Check-out 11:00", "HX-4471", "Door code 1942", "Directions", "booking.pdf", "Edit in plan"];
      const at = order.map((t) => text.indexOf(t));
      expect(at.every((i) => i >= 0)).toBe(true);
      expect([...at].sort((a, b) => a - b)).toEqual(at);
      expect(within(details).getByRole("link", { name: "Edit in plan" })).toHaveAttribute("href", "/trips/t1/plan#stop-s1");
    });

    it("no bed: nothing renders", () => {
      const { container } = render(<TonightCard tripId="t1" tonight={null} isLastDay={false} stopId="s1" size="phone" variant="top" />);
      expect(container.firstChild).toBeNull();
    });

    it("omitting variant keeps the side card", () => {
      render(<TonightCard tripId="t1" tonight={hotel} isLastDay={false} stopId="s1" size="phone" />);
      expect(screen.getByText("Night 1 of 3 · check-out Mon 14 Dec")).toBeInTheDocument();
      expect(screen.queryByText("6 Rue des Couples, Strasbourg")).toBeNull();
    });
  });
});
