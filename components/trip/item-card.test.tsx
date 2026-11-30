import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as React from "react";

// ---------------------------------------------------------------------------
// Mock the heavy server-side dependency chain that item-card pulls in via
// cost-editor → server/actions/costs → lib/guards → lib/auth → Better Auth.
// Only the module that cannot be resolved in jsdom (Better Auth) is the blocker;
// guard it at the closest call-site so the component tree can render cleanly.
// ---------------------------------------------------------------------------

vi.mock("@/server/actions/costs", () => ({
  createCost: vi.fn(),
  updateCost: vi.fn(),
  deleteCost: vi.fn(),
}));

vi.mock("@/server/actions/notes", () => ({
  createNote: vi.fn(),
  deleteNote: vi.fn(),
}));

vi.mock("@/server/actions/attachments", () => ({
  uploadAttachment: vi.fn(),
  deleteAttachment: vi.fn(),
}));

vi.mock("@/server/actions/votes", () => ({
  upsertVote: vi.fn(),
  deleteVote: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/",
}));

// Import AFTER mocks are registered (vitest hoists vi.mock, so the order is safe).
import { ItemCard, type ItemCardItem } from "./item-card";

// ---------------------------------------------------------------------------
// Minimal item fixture
// ---------------------------------------------------------------------------

const baseItem: ItemCardItem = {
  id: "item-1", bookingStateSet: false, endAddress: null,
  title: "Eiffel Tower",
  category: "SIGHTSEEING",
};

describe("ItemCard — closed venue badge", () => {
  const renderIdea = (businessStatus: string | null) =>
    render(<ItemCard item={{ ...baseItem, businessStatus }} mode="wishlist" />);

  it("badges a venue closed for good", () => {
    renderIdea("CLOSED_PERMANENTLY");
    expect(screen.getByText("Closed for good")).toBeInTheDocument();
  });

  it("badges a temporarily closed venue", () => {
    renderIdea("CLOSED_TEMPORARILY");
    expect(screen.getByText("Temporarily closed")).toBeInTheDocument();
  });

  it("shows nothing for an operational venue", () => {
    renderIdea("OPERATIONAL");
    expect(screen.queryByText("Closed for good")).toBeNull();
    expect(screen.queryByText("Temporarily closed")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// FIX 3 — AttachmentPopover guard symmetry with NoteThread
// ---------------------------------------------------------------------------

describe("ItemCard — AttachmentPopover guard symmetry", () => {
  it("renders AttachmentPopover in wishlist mode when attachments + tripId are provided", () => {
    render(
      <ItemCard
        item={baseItem}
        mode="wishlist"
        tripId="trip-1"
        attachments={[]}
      />,
    );
    // AttachmentPopover renders a trigger button with aria-label containing "Attachment"
    const btn = screen.queryByRole("button", { name: /attachment/i });
    expect(btn).not.toBeNull();
  });

  it("does NOT render AttachmentPopover in scheduled mode (guard symmetry)", () => {
    render(
      <ItemCard
        item={baseItem}
        mode="scheduled"
        tripId="trip-1"
        attachments={[]}
      />,
    );
    const btn = screen.queryByRole("button", { name: /attachment/i });
    expect(btn).toBeNull();
  });

  it("does NOT render AttachmentPopover when attachments is undefined", () => {
    render(
      <ItemCard
        item={baseItem}
        mode="wishlist"
        tripId="trip-1"
        // attachments intentionally absent
      />,
    );
    const btn = screen.queryByRole("button", { name: /attachment/i });
    expect(btn).toBeNull();
  });

  it("does NOT render AttachmentPopover when tripId is absent", () => {
    render(
      <ItemCard
        item={baseItem}
        mode="wishlist"
        attachments={[]}
        // tripId intentionally absent
      />,
    );
    const btn = screen.queryByRole("button", { name: /attachment/i });
    expect(btn).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Bold-Modular: full-width coral Schedule button (wishlist mode)
// ---------------------------------------------------------------------------

describe("ItemCard — Playground kit Schedule button", () => {
  // Task 11 (phase 3): the full-width ink bar became the kit's secondary pill
  // (DWishlist "Add to a stop" treatment), left-aligned, 44px tall. Copy stays
  // "Schedule this" — the dialog schedules to a date, not to a stop.
  it("renders the Schedule action as a kit secondary button, not a full-width bar", () => {
    const onSchedule = vi.fn();
    render(
      <ItemCard
        item={baseItem}
        mode="wishlist"
        tripId="trip-1"
        attachments={[]}
        onSchedule={onSchedule}
      />,
    );
    const btn = screen.getByRole("button", { name: "Schedule Eiffel Tower" });
    expect(btn).toHaveTextContent("Schedule this");
    expect(btn.className).not.toMatch(/\bw-full\b/);
    expect(btn.className).toMatch(/\bbg-card\b/);
    expect(btn.className).toMatch(/\bh-11\b/);
  });
});

// ---------------------------------------------------------------------------
// Task 11 (phase 3): wishlist card to the Playground kit (DWishlist/Wishlist)
// ---------------------------------------------------------------------------

describe("ItemCard — Playground kit wishlist card", () => {
  it("is a kit Card: 2px outline + hard shadow, not the old soft rounded-3xl card", () => {
    render(<ItemCard item={baseItem} mode="wishlist" />);
    const card = screen.getByTestId("item-card-item-1");
    expect(card.className).toMatch(/\bborder-2\b/);
    expect(card.className).toMatch(/\bshadow-hard-2\b/);
    expect(card.className).not.toMatch(/rounded-3xl|shadow-soft/);
    expect(card.className).toMatch(/\bbg-card\b/);
  });

  it("bare, inside a sheet that already names the idea: no outline, shadow or second title", () => {
    render(<ItemCard item={baseItem} mode="wishlist" bare />);
    const card = screen.getByTestId("item-card-item-1");
    expect(card.className).toMatch(/\bborder-0\b/);
    expect(card.className).toMatch(/\bshadow-none\b/);
    expect(card.className).not.toMatch(/\bshadow-hard-2\b/);
    expect(screen.queryByRole("heading", { name: "Eiffel Tower" })).toBeNull();
  });

  it("titles the idea with a kit display heading", () => {
    render(<ItemCard item={baseItem} mode="wishlist" />);
    const h = screen.getByRole("heading", { name: "Eiffel Tower" });
    expect(h.className).toMatch(/\bfont-extrabold\b/);
    expect(h.className).toMatch(/\bfont-display\b/);
  });

  it("shows the category as a CategoryPill on its ramp hue, not raw palette", () => {
    render(<ItemCard item={{ ...baseItem, category: "FOOD" }} mode="wishlist" />);
    const pill = screen.getByText("Food & Drink");
    expect(pill.className).toMatch(/\bbg-hue-sun\b/);
    expect(pill.className).not.toMatch(/\b(amber|stone|slate|emerald)-\d/);
  });

  it("takes the kit's sun tone as an island when asked", () => {
    render(<ItemCard item={baseItem} mode="wishlist" tone="sun" />);
    const card = screen.getByTestId("item-card-item-1");
    expect(card.className).toMatch(/\bisland\b/);
    expect(card.className).toMatch(/\bbg-sun\b/);
  });

  it("marks a placed idea with a success fill and an 'in this plan' status chip inside the card", () => {
    render(<ItemCard item={baseItem} mode="wishlist" tone="sun" placed />);
    const card = screen.getByTestId("item-card-item-1");
    // Status, not identity: the kit's teal "in plan" card is --success here.
    expect(card.className).toMatch(/\bbg-success\b/);
    expect(card.className).not.toMatch(/\bbg-sun\b/);
    const marker = screen.getByTestId("placed-marker-item-1");
    expect(card).toContainElement(marker);
    expect(marker).toHaveTextContent("in this plan");
  });

  it("gives every icon-only action an accessible name", () => {
    render(
      <ItemCard
        item={baseItem}
        mode="wishlist"
        tripId="t1"
        currentUserId="u1"
        notes={[]}
        onEdit={() => {}}
        onDelete={() => {}}
      />,
    );
    expect(screen.getByRole("button", { name: "Edit Eiffel Tower" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete Eiffel Tower" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "More actions for Eiffel Tower" })).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// CardActionCluster adoption — wishlist mode mobile overflow
// ---------------------------------------------------------------------------

describe("ItemCard wishlist mobile overflow", () => {
  it("folds Delete into the overflow menu in wishlist mode", async () => {
    const user = userEvent.setup();
    render(
      <ItemCard
        item={baseItem}
        mode="wishlist"
        tripId="t1"
        currentUserId="u1"
        notes={[]}
        attachments={[]}
        onEdit={() => {}}
        onDelete={() => {}}
      />,
    );
    const trigger = screen.getByRole("button", {
      name: `More actions for ${baseItem.title}`,
    });
    await user.click(trigger);
    expect(await screen.findByRole("menuitem", { name: /delete/i })).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Task 19 (HG-02/HG-10): the map pin means one thing — has a location
// ---------------------------------------------------------------------------

describe("ItemCard — map pin is not decorative", () => {
  it("shows no map pin beside an item's stop name", () => {
    // The stop name is not a location link — nothing happens if you tap it.
    const { container } = render(
      <ItemCard item={{ ...baseItem, stopName: "Rome", address: null, lat: null, lng: null }} mode="wishlist" />,
    );
    expect(container.querySelectorAll("svg.lucide-map-pin")).toHaveLength(0);
    expect(screen.getByText("Rome")).toBeInTheDocument();
  });

  it("shows exactly one map pin for an item with an address — the map link's", () => {
    const { container } = render(
      <ItemCard item={{ ...baseItem, stopName: "Rome", address: "Piazza del Colosseo", lat: 41.89, lng: 12.49 }} mode="wishlist" />,
    );
    expect(container.querySelectorAll("svg.lucide-map-pin")).toHaveLength(1);
  });

  it("links a wishlist idea with a placeId through query_place_id", () => {
    const { container } = render(
      <ItemCard item={{ ...baseItem, stopName: "Paris", address: "Champ de Mars", lat: 48.86, lng: 2.34, placeId: "ChIJeiffel" }} mode="wishlist" />,
    );
    expect(container.querySelector("a[href*='query_place_id=ChIJeiffel']")).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Task 9 (CONTEXT.md "Item photo", spec §I)
// ---------------------------------------------------------------------------

describe("ItemCard — Item photo (Task 9)", () => {
  it("shows an item-photo-thumb (wishlist mode) when the item has a photoUrl", () => {
    render(
      <ItemCard item={{ ...baseItem, photoUrl: "/api/attachments/att-1" }} mode="wishlist" />,
    );
    expect(screen.getByTestId("item-photo-thumb")).toBeInTheDocument();
  });

  it("shows no item-photo-thumb (wishlist mode) when the item has no photoUrl", () => {
    render(<ItemCard item={baseItem} mode="wishlist" />);
    expect(screen.queryByTestId("item-photo-thumb")).not.toBeInTheDocument();
  });
});

describe("ItemCard — notes clamp", () => {
  it("clamps notes to two lines by default; expanded lifts the clamp", () => {
    const item = { ...baseItem, notes: "A long note" };
    const { unmount } = render(<ItemCard item={item} mode="wishlist" />);
    expect(screen.getByText("A long note")).toHaveClass("line-clamp-2");
    unmount();
    render(<ItemCard item={item} mode="wishlist" expanded />);
    expect(screen.getByText("A long note")).not.toHaveClass("line-clamp-2");
  });
});

describe("ItemCard highlight (Booking import)", () => {
  it("marks title, category, time, address and booking", () => {
    const { container } = render(
      <ItemCard
        mode="scheduled"
        item={{ id: "p4", bookingStateSet: false, endAddress: null, title: "Pena Palace entry", category: "OTHER", date: "2026-12-04", startTime: "09:30", address: "Pena Palace", booking: "PENA-1" }}
        highlight={["title", "category", "startTime", "address", "booking"]}
      />,
    );
    const marked = [...container.querySelectorAll("[data-highlight]")].map((el) => el.getAttribute("data-highlight"));
    expect(marked.sort()).toEqual(["address", "booking", "category", "startTime", "title"]);
  });
});

describe("ItemCard Booking state (spec 2026-10-17 R2)", () => {
  it("shows To book and its book-by date (scheduled mode)", () => {
    render(<ItemCard item={{ ...baseItem, bookingState: "TO_BOOK", bookBy: "2026-11-20" }} mode="scheduled" />);
    expect(screen.getByText("To book")).toBeInTheDocument();
    expect(screen.getByText("Book by 20 Nov")).toBeInTheDocument();
  });
  it("a Booked thing shows no badge (scheduled mode)", () => {
    render(<ItemCard item={{ ...baseItem, bookingState: "BOOKED" }} mode="scheduled" />);
    expect(screen.queryByText("To book")).not.toBeInTheDocument();
  });
  it("shows To book and its book-by date (wishlist mode)", () => {
    render(<ItemCard item={{ ...baseItem, bookingState: "TO_BOOK", bookBy: "2026-11-20" }} mode="wishlist" />);
    expect(screen.getByText("To book")).toBeInTheDocument();
    expect(screen.getByText("Book by 20 Nov")).toBeInTheDocument();
  });
  it("a Booked thing shows no badge (wishlist mode)", () => {
    render(<ItemCard item={{ ...baseItem, bookingState: "BOOKED" }} mode="wishlist" />);
    expect(screen.queryByText("To book")).not.toBeInTheDocument();
  });
});

describe("ItemCard Slot time (spec 2026-10-17 R3)", () => {
  it("shows the slot, the margin and Non-refundable (scheduled mode)", () => {
    render(
      <ItemCard
        mode="scheduled"
        item={{ id: "i1", bookingStateSet: false, endAddress: null, title: "Tour", category: "ACTIVITY", startTime: "11:45", slotTime: "12:00", arriveByMinutes: 15, refundable: false }}
      />,
    );
    expect(screen.getByText("Slot 12:00 · be there 11:45")).toBeInTheDocument();
    expect(screen.getByText("Non-refundable")).toBeInTheDocument();
  });
  it("shows Non-refundable (wishlist mode)", () => {
    render(<ItemCard item={{ ...baseItem, refundable: false }} mode="wishlist" />);
    expect(screen.getByText("Non-refundable")).toBeInTheDocument();
  });
});

describe("ItemCard Opening hours", () => {
  const span = [["10:00", "18:00"]] as [string, string][];
  const HOURS = { week: { mon: [] as [string, string][], tue: span, wed: span, thu: span, fri: span, sat: span, sun: span }, seasons: [], closed: [] };

  it("shows the day's hours (scheduled mode)", () => {
    render(
      <ItemCard mode="scheduled" item={{ id: "i1", bookingStateSet: false, endAddress: null, title: "Lello", category: "SIGHTSEEING", date: "2027-05-31", openingHours: HOURS }} />,
    );
    expect(screen.getByText("Closed on Mondays")).toBeInTheDocument();
  });

  it("shows the line in wishlist mode only once a date is set", () => {
    const { rerender } = render(<ItemCard mode="wishlist" item={{ ...baseItem, openingHours: HOURS }} />);
    expect(screen.queryByTestId("opening-hours-line")).not.toBeInTheDocument();
    rerender(<ItemCard mode="wishlist" item={{ ...baseItem, date: "2027-05-31", openingHours: HOURS }} />);
    expect(screen.getByText("Closed on Mondays")).toBeInTheDocument();
  });
});
