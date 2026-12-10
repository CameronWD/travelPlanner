import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  requireTripAccess,
  requireGlobeAccess,
  itemFindMany,
  noteFindMany,
  checklistItemFindMany,
  activityFindMany,
  markerFindMany,
  listTemplates,
  listRemindersForTrip,
  loadTripPlanForMcp,
  loadCostsForMcp,
  loadAttachmentIndexForMcp,
  loadAttachmentContentForMcp,
  loadBudget,
  loadFlags,
  loadSurpriseVisibility,
  loadStopForMcp,
  loadItemForMcp,
  loadTransportForMcp,
  loadAccommodationForMcp,
  loadDayForMcp,
  loadPackingViewer,
} = vi.hoisted(() => ({
  requireTripAccess: vi.fn(),
  requireGlobeAccess: vi.fn(),
  itemFindMany: vi.fn(),
  noteFindMany: vi.fn(),
  checklistItemFindMany: vi.fn(),
  activityFindMany: vi.fn(),
  markerFindMany: vi.fn(),
  listTemplates: vi.fn(),
  listRemindersForTrip: vi.fn(),
  loadTripPlanForMcp: vi.fn(),
  loadCostsForMcp: vi.fn(),
  loadAttachmentIndexForMcp: vi.fn(),
  loadAttachmentContentForMcp: vi.fn(),
  loadBudget: vi.fn(),
  loadFlags: vi.fn(),
  loadSurpriseVisibility: vi.fn(),
  loadStopForMcp: vi.fn(),
  loadItemForMcp: vi.fn(),
  loadTransportForMcp: vi.fn(),
  loadAccommodationForMcp: vi.fn(),
  loadDayForMcp: vi.fn(),
  loadPackingViewer: vi.fn(),
}));

vi.mock("@/lib/guards", () => ({ requireTripAccess }));
vi.mock("@/lib/globe", () => ({ requireGlobeAccess }));
vi.mock("@/lib/db", () => ({
  db: {
    item: { findMany: itemFindMany },
    note: { findMany: noteFindMany },
    checklistItem: { findMany: checklistItemFindMany },
    activity: { findMany: activityFindMany },
    marker: { findMany: markerFindMany },
  },
}));
vi.mock("@/server/actions/checklists", () => ({ listTemplates }));
vi.mock("@/lib/packing-viewer", () => ({ loadPackingViewer }));
vi.mock("@/lib/reminder-reads", () => ({ listRemindersForTrip }));
vi.mock("../reads/trip-plan", () => ({ loadTripPlanForMcp }));
vi.mock("../reads/costs", () => ({ loadCostsForMcp }));
vi.mock("../reads/attachments", () => ({ loadAttachmentIndexForMcp }));
vi.mock("../reads/attachment-content", () => ({ loadAttachmentContentForMcp }));
vi.mock("../reads/entities", () => ({ loadStopForMcp, loadItemForMcp, loadTransportForMcp, loadAccommodationForMcp }));
vi.mock("../reads/day", () => ({ loadDayForMcp }));
vi.mock("@/lib/money/budget-loader", () => ({ loadBudget }));
vi.mock("@/lib/flags-loader", () => ({ loadFlags }));
vi.mock("@/lib/surprise-visibility", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/surprise-visibility")>();
  loadSurpriseVisibility.mockImplementation(async () => actual.NO_SURPRISES);
  return { ...actual, loadSurpriseVisibility };
});
vi.mock("@/lib/error-sink", () => ({ reportError: vi.fn() }));

import { connectTestClient } from "../test-client";
import { NOT_FOUND_TEXT } from "../run-tool";
import { hiddenVisibility, MARKER_WHERE } from "@/test/helpers/surprise-visibility";
import { reminderItem } from "@/test/helpers/reminder-item";

const TRIP_ID = "trip-1";
const notFoundErr = () => Object.assign(new Error("nf"), { digest: "NEXT_HTTP_ERROR_FALLBACK;404" });

const traveller = (id: string, name: string) => ({ id, name, image: null, displayName: null, email: null });

describe("read tools", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireTripAccess.mockResolvedValue({ user: { id: "u1" }, membership: {} });
    loadPackingViewer.mockResolvedValue({ userId: "u1", open: true });
    requireGlobeAccess.mockResolvedValue({ user: { id: "u1" }, globe: { id: "g1" } });
    // Each of these mocked loaders checks access first, same as the real ones.
    loadTripPlanForMcp.mockImplementation(async (tripId: string) => {
      await requireTripAccess(tripId);
      return { trip: { id: tripId }, stops: [], transports: [], chapters: [] };
    });
    listRemindersForTrip.mockImplementation(async (tripId: string) => {
      await requireTripAccess(tripId);
      return [];
    });
    loadBudget.mockImplementation(async (tripId: string) => {
      await requireTripAccess(tripId);
      return { homeCurrency: "GBP", grandTotal: { costTotalMinor: 0, paidTotalMinor: 0 }, byCategory: [], byStop: [], byDay: [], byChapter: [], missingRates: [], hasMissingRates: false };
    });
    loadFlags.mockImplementation(async (tripId: string) => {
      await requireTripAccess(tripId);
      return { shown: [], markedFine: [] };
    });
    loadCostsForMcp.mockImplementation(async (tripId: string) => {
      await requireTripAccess(tripId);
      return { homeCurrency: "AUD", today: "2026-01-01", costs: [] };
    });
    loadAttachmentIndexForMcp.mockImplementation(async (tripId: string) => {
      await requireTripAccess(tripId);
      return { attachments: [] };
    });
  });

  it("registers every Task 9 tool", async () => {
    const c = await connectTestClient();
    const names = (await c.listTools()).tools.map((t) => t.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "get_trip_plan",
        "get_wishlist",
        "get_notes",
        "get_reminders",
        "get_checklists",
        "get_activity",
        "list_globe_markers",
      ]),
    );
  });

  it("the tool list has no search_places", async () => {
    const c = await connectTestClient();
    const names = (await c.listTools()).tools.map((t) => t.name);
    expect(names).not.toContain("search_places");
  });

  it("registers every Task 10 tool", async () => {
    const c = await connectTestClient();
    const names = (await c.listTools()).tools.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(["get_budget", "get_flags"]));
  });

  it("get_budget returns the loader's result trimmed to the small shape", async () => {
    loadBudget.mockResolvedValue({
      homeCurrency: "GBP",
      grandTotal: { costTotalMinor: 120000, paidTotalMinor: 5000 },
      byCategory: [{ category: "FLIGHT", costTotalMinor: 80000, paidTotalMinor: 0 }],
      byStop: [{ stopId: "s1", stopName: "Rome", costTotalMinor: 40000, paidTotalMinor: 5000 }],
      byDay: [{ dateISO: "2026-01-01", costTotalMinor: 0, paidTotalMinor: 0 }],
      byChapter: [{ chapterId: "c1", chapterName: "Italy", colour: "sky", costTotalMinor: 40000, paidTotalMinor: 5000 }],
      missingRates: ["JPY"],
      hasMissingRates: true,
    });
    const c = await connectTestClient();
    const r = await c.callTool({ name: "get_budget", arguments: { tripId: TRIP_ID } });
    expect(r.isError).toBeFalsy();
    // Surprise (ADR 0051): the acting Traveller's id is resolved by this
    // tool's own requireTripAccess and passed to the loader as viewerId.
    expect(loadBudget).toHaveBeenCalledWith(TRIP_ID, "u1");
    expect(JSON.parse((r.content as { text: string }[])[0].text)).toEqual({
      homeCurrency: "GBP",
      grandTotal: { costTotalMinor: 120000, paidTotalMinor: 5000 },
      byCategory: [{ category: "FLIGHT", costTotalMinor: 80000, paidTotalMinor: 0 }],
      byStop: [{ stopId: "s1", stopName: "Rome", costTotalMinor: 40000, paidTotalMinor: 5000 }],
      missingRates: ["JPY"],
    });
  });

  it("get_flags reshapes the loader's Flags to severity/title/detail/stopId", async () => {
    loadFlags.mockResolvedValue({
      shown: [
        { id: "stop-without-accommodation", severity: "warning", message: "Rome has no accommodation booked.", targetType: "STOP", stopId: "s1" },
        { id: "hard-end-over", severity: "warning", message: "Your trip runs past its hard end date.", targetType: "TRIP" },
      ],
      markedFine: [],
    });
    const c = await connectTestClient();
    const r = await c.callTool({ name: "get_flags", arguments: { tripId: TRIP_ID } });
    expect(r.isError).toBeFalsy();
    expect(JSON.parse((r.content as { text: string }[])[0].text)).toEqual({
      flags: [
        { severity: "warning", title: "stop", detail: "Rome has no accommodation booked.", stopId: "s1", itemId: null, flagId: null, fingerprint: null, shortfall: null, readyLeg: null, suggestedArrAt: null },
        { severity: "warning", title: "trip", detail: "Your trip runs past its hard end date.", stopId: null, itemId: null, flagId: null, fingerprint: null, shortfall: null, readyLeg: null, suggestedArrAt: null },
      ],
      markedFine: [],
    });
  });

  it("get_flags gives each travel-time Flag its flagId and fingerprint and lists the Marked fine ones (spec 2026-11-18 T5)", async () => {
    loadFlags.mockResolvedValue({
      shown: [{ id: "tight-a-b", severity: "warning", message: "Tight on 2026-07-02 between Louvre and Lunch.", targetType: "DAY", date: "2026-07-02", fingerprint: "fp-1", between: { from: "Louvre", to: "Lunch" }, hop: { fromItemId: "a", toItemId: "b", mode: "WALK", modeSetByHand: false } }],
      markedFine: [
        { id: "tight-c-d", severity: "info", message: "Cutting it close between Tea and Tower.", targetType: "DAY", fingerprint: "fp-2", markedByName: "Xanthia", markedAt: new Date("2026-06-01T10:00:00Z") },
      ],
    });
    const c = await connectTestClient();
    const r = await c.callTool({ name: "get_flags", arguments: { tripId: TRIP_ID } });
    expect(JSON.parse((r.content as { text: string }[])[0].text)).toEqual({
      flags: [{ severity: "warning", title: "day", detail: "Tight on 2026-07-02 between Louvre and Lunch.", stopId: null, itemId: null, flagId: "tight-a-b", fingerprint: "fp-1", shortfall: null, readyLeg: null, suggestedArrAt: null }],
      markedFine: [{ flagId: "tight-c-d", detail: "Cutting it close between Tea and Tower.", by: "Xanthia", at: "2026-06-01T10:00:00.000Z" }],
    });
  });

  it("get_flags gives a drive Flag its flagId and fingerprint", async () => {
    loadFlags.mockResolvedValue({
      shown: [
        {
          id: "drive-short-t1", severity: "warning", targetType: "DAY", date: "2026-12-05", fingerprint: "fp-d", between: { from: "Brisbane", to: "Tweed Heads" },
          rearrive: { transportId: "t1", arrAt: "2026-12-05T00:12:00.000Z", label: "Set arrival to 11:12" },
          message: "Drive from Brisbane to Tweed Heads on 2026-12-05: your times allow 1h but the road takes about 1h 12m.",
        },
      ],
      markedFine: [],
    });
    const c = await connectTestClient();
    const r = await c.callTool({ name: "get_flags", arguments: { tripId: TRIP_ID } });
    expect(JSON.parse((r.content as { text: string }[])[0].text).flags).toEqual([
      {
        severity: "warning", title: "day", stopId: null, itemId: null, flagId: "drive-short-t1", fingerprint: "fp-d", shortfall: null, readyLeg: null, suggestedArrAt: "2026-12-05T00:12:00.000Z",
        detail: "Drive from Brisbane to Tweed Heads on 2026-12-05: your times allow 1h but the road takes about 1h 12m.",
      },
    ]);
  });

  it("get_flags gives a very short stay Flag its flagId and fingerprint", async () => {
    loadFlags.mockResolvedValue({
      shown: [{ id: "short-stay-s1", severity: "info", targetType: "STOP", targetId: "s1", message: "Only 1 night in Lisbon.", fingerprint: "nights:1" }],
      markedFine: [],
    });
    const c = await connectTestClient();
    const r = await c.callTool({ name: "get_flags", arguments: { tripId: TRIP_ID } });
    expect(JSON.parse((r.content as { text: string }[])[0].text).flags).toEqual([
      { severity: "info", title: "stop", detail: "Only 1 night in Lisbon.", stopId: null, itemId: null, flagId: "short-stay-s1", fingerprint: "nights:1", shortfall: null, readyLeg: null, suggestedArrAt: null },
    ]);
  });

  it("get_flags carries a missing-home Flag's ready leg for add_transport, times as ISO (spec 2026-12-02 J4)", async () => {
    const readyLeg = {
      direction: "home", mode: "CAR", minutes: 40, estimated: false,
      point: { name: "Brisbane Airport (BNE)", placeId: "ChIJ-bne", lat: -27.38, lng: 153.12, countryCode: "au", timezone: "Australia/Brisbane" },
      depAt: "2026-12-29T05:55:00.000Z", arrAt: "2026-12-29T06:35:00.000Z",
    };
    loadFlags.mockResolvedValue({
      shown: [{
        id: "missing-home-return", severity: "info", message: "How are you getting home from BNE?", targetType: "TRANSPORT",
        connection: { from: "s9", to: "home" }, shortfall: { direction: "home", pointName: "Brisbane Airport (BNE)" }, readyLeg,
      }],
      markedFine: [],
    });
    const c = await connectTestClient();
    const r = await c.callTool({ name: "get_flags", arguments: { tripId: TRIP_ID } });
    expect(JSON.parse((r.content as { text: string }[])[0].text).flags).toEqual([{
      severity: "info", title: "transport", detail: "How are you getting home from BNE?", stopId: null, itemId: null, flagId: null, fingerprint: null,
      shortfall: { direction: "home", pointName: "Brisbane Airport (BNE)" }, readyLeg, suggestedArrAt: null,
    }]);
    const { tools } = await c.listTools();
    expect(tools.find((t) => t.name === "get_flags")?.description).toMatch(/readyLeg[^.]*add_transport/);
    expect(tools.find((t) => t.name === "get_flags")?.description).toMatch(/suggestedArrAt[^.]*[\s\S]*update_transport with that value as arrAt/);
    expect(tools.find((t) => t.name === "get_flags")?.description).toMatch(/When depAt or arrAt is null, ask the Traveller/);
  });

  it("get_flags names where a journey stops short even with no ready leg, so the missing leg is from or to that point", async () => {
    loadFlags.mockResolvedValue({
      shown: [{
        id: "missing-home-return", severity: "info", message: "How are you getting home from BNE?", targetType: "TRANSPORT",
        connection: { from: "s9", to: "home" }, shortfall: { direction: "home", pointName: "Brisbane Airport (BNE)" },
      }],
      markedFine: [],
    });
    const c = await connectTestClient();
    const r = await c.callTool({ name: "get_flags", arguments: { tripId: TRIP_ID } });
    expect(JSON.parse((r.content as { text: string }[])[0].text).flags[0]).toMatchObject({
      shortfall: { direction: "home", pointName: "Brisbane Airport (BNE)" }, readyLeg: null,
    });
    const { tools } = await c.listTools();
    expect(tools.find((t) => t.name === "get_flags")?.description).toMatch(/shortfall[^.]*readyLeg null[^.]*point/);
  });

  it("get_flags' markedFine omits rows about a Surprise hidden from the caller: it is the caller's own Flags, never the raw rows", async () => {
    loadFlags.mockImplementation(async (_tripId: string, viewerId: string) => ({
      shown: [],
      markedFine:
        viewerId === "u1"
          ? []
          : [{ id: "tight-a-hidden", severity: "info", message: "Cutting it close between Lunch and the Surprise.", targetType: "DAY", fingerprint: "fp", markedByName: "Sam", markedAt: new Date() }],
    }));
    const c = await connectTestClient();
    const r = await c.callTool({ name: "get_flags", arguments: { tripId: TRIP_ID } });
    expect(loadFlags).toHaveBeenCalledWith(TRIP_ID, "u1");
    expect(JSON.parse((r.content as { text: string }[])[0].text).markedFine).toEqual([]);
  });

  it("get_flags names the Item an item Flag is about, so Claude can open or fix it (spec 2026-10-17 R7)", async () => {
    loadFlags.mockResolvedValue({
      shown: [
        { id: "item-closed-i1", severity: "warning", message: "Memorium Nuremberg Trials is closed on Tuesdays.", targetType: "ITEM", targetId: "i1", date: "2026-12-08", stopId: "s1" },
        { id: "still-to-book-t1", severity: "info", message: "The train from Nuremberg to Munich is still to book and leaves in 8 days (Wed 9 Dec).", targetType: "TRANSPORT", targetId: "t1", stopId: "s1" },
      ],
      markedFine: [],
    });
    const c = await connectTestClient();
    const r = await c.callTool({ name: "get_flags", arguments: { tripId: TRIP_ID } });
    expect(JSON.parse((r.content as { text: string }[])[0].text).flags).toEqual([
      { severity: "warning", title: "item", detail: "Memorium Nuremberg Trials is closed on Tuesdays.", stopId: "s1", itemId: "i1", flagId: null, fingerprint: null, shortfall: null, readyLeg: null, suggestedArrAt: null },
      { severity: "info", title: "transport", detail: "The train from Nuremberg to Munich is still to book and leaves in 8 days (Wed 9 Dec).", stopId: "s1", itemId: null, flagId: null, fingerprint: null, shortfall: null, readyLeg: null, suggestedArrAt: null },
    ]);
  });

  it("get_flags asks the loader as the acting Traveller (Surprise, ADR 0051)", async () => {
    const c = await connectTestClient();
    await c.callTool({ name: "get_flags", arguments: { tripId: TRIP_ID } });
    expect(loadFlags).toHaveBeenCalledWith(TRIP_ID, "u1");
  });

  it("get_activity keeps rows inside a Surprise hidden from the acting Traveller in the database (ADR 0051)", async () => {
    loadSurpriseVisibility.mockResolvedValueOnce(hiddenVisibility({ viewerId: "u1", hiddenStopIds: ["s1"] }));
    activityFindMany.mockResolvedValue([]);
    const c = await connectTestClient();
    await c.callTool({ name: "get_activity", arguments: { tripId: TRIP_ID, since: "2026-01-01T00:00:00Z" } });
    expect(loadSurpriseVisibility).toHaveBeenCalledWith(TRIP_ID, "u1");
    expect(activityFindMany.mock.calls[0][0].where).toEqual({
      tripId: TRIP_ID,
      createdAt: { gte: new Date("2026-01-01T00:00:00Z") },
      ...MARKER_WHERE.activity,
    });
  });

  it("get_notes keeps Notes inside a Surprise hidden from the acting Traveller in the database (ADR 0051)", async () => {
    loadSurpriseVisibility.mockResolvedValueOnce(hiddenVisibility({ viewerId: "u1", hiddenStopIds: ["s1"] }));
    noteFindMany.mockResolvedValue([]);
    const c = await connectTestClient();
    await c.callTool({ name: "get_notes", arguments: { tripId: TRIP_ID } });
    expect(loadSurpriseVisibility).toHaveBeenCalledWith(TRIP_ID, "u1");
    expect(noteFindMany.mock.calls[0][0].where).toEqual({ tripId: TRIP_ID, ...MARKER_WHERE.note });
  });

  it("get_trip_plan returns the loader's plan", async () => {
    loadTripPlanForMcp.mockResolvedValue({ trip: { id: TRIP_ID, name: "Japan" }, stops: [], transports: [], chapters: [] });
    const c = await connectTestClient();
    const r = await c.callTool({ name: "get_trip_plan", arguments: { tripId: TRIP_ID } });
    expect(r.isError).toBeFalsy();
    expect(JSON.parse((r.content as { text: string }[])[0].text)).toEqual({
      trip: { id: TRIP_ID, name: "Japan" },
      stops: [],
      transports: [],
      chapters: [],
    });
  });

  it("list_costs is registered and returns the loader's result as JSON", async () => {
    loadCostsForMcp.mockResolvedValue({
      homeCurrency: "AUD",
      today: "2026-12-01",
      costs: [
        {
          id: "c1",
          amount: { minor: 54000, currency: "EUR", formatted: "540.00" },
          home: { minor: 95000, currency: "AUD", formatted: "950.00" },
          paid: null,
          dueDate: "2026-12-10",
          daysUntilDue: 9,
          settlement: "before-you-go",
          label: "Dinner",
          category: "Activity",
          owner: { kind: "ITEM", label: "Thing to do: Vatican tour at Rome" },
        },
      ],
    });
    const c = await connectTestClient();
    const names = (await c.listTools()).tools.map((t) => t.name);
    expect(names).toContain("list_costs");
    const r = await c.callTool({ name: "list_costs", arguments: { tripId: TRIP_ID, unpaidOnly: true, dueWithinDays: 14 } });
    expect(r.isError).toBeFalsy();
    expect(loadCostsForMcp).toHaveBeenCalledWith(TRIP_ID, { unpaidOnly: true, dueWithinDays: 14 });
    expect(JSON.parse((r.content as { text: string }[])[0].text)).toEqual({
      homeCurrency: "AUD",
      today: "2026-12-01",
      costs: [
        {
          id: "c1",
          amount: { minor: 54000, currency: "EUR", formatted: "540.00" },
          home: { minor: 95000, currency: "AUD", formatted: "950.00" },
          paid: null,
          dueDate: "2026-12-10",
          daysUntilDue: 9,
          settlement: "before-you-go",
          label: "Dinner",
          category: "Activity",
          owner: { kind: "ITEM", label: "Thing to do: Vatican tour at Rome" },
        },
      ],
    });
  });

  it("list_attachments is registered and returns the loader's result as JSON", async () => {
    loadAttachmentIndexForMcp.mockResolvedValue({
      attachments: [
        {
          id: "att-1",
          title: "Boarding pass",
          filename: "boarding-pass.pdf",
          mime: "application/pdf",
          size: 1234,
          uploadedBy: "Cam",
          owner: { kind: "TRANSPORT", label: "Transport: home → Tokyo" },
        },
      ],
    });
    const c = await connectTestClient();
    const names = (await c.listTools()).tools.map((t) => t.name);
    expect(names).toContain("list_attachments");
    const r = await c.callTool({ name: "list_attachments", arguments: { tripId: TRIP_ID } });
    expect(r.isError).toBeFalsy();
    expect(loadAttachmentIndexForMcp).toHaveBeenCalledWith(TRIP_ID);
    expect(JSON.parse((r.content as { text: string }[])[0].text)).toEqual({
      attachments: [
        {
          id: "att-1",
          title: "Boarding pass",
          filename: "boarding-pass.pdf",
          mime: "application/pdf",
          size: 1234,
          uploadedBy: "Cam",
          owner: { kind: "TRANSPORT", label: "Transport: home → Tokyo" },
        },
      ],
    });
  });

  it("get_attachment is registered and passes the loader's content through, image included", async () => {
    loadAttachmentContentForMcp.mockResolvedValue([
      { type: "text", text: "Castle tickets (c.png, image/png, 200 KB)" },
      { type: "image", data: "aGk=", mimeType: "image/png" },
    ]);
    const c = await connectTestClient();
    const tool = (await c.listTools()).tools.find((t) => t.name === "get_attachment");
    expect(tool?.annotations?.readOnlyHint).toBe(true);
    const r = await c.callTool({ name: "get_attachment", arguments: { attachmentId: "att-1" } });
    expect(r.isError).toBeFalsy();
    expect(loadAttachmentContentForMcp).toHaveBeenCalledWith("att-1");
    expect(r.content).toEqual([
      { type: "text", text: "Castle tickets (c.png, image/png, 200 KB)" },
      { type: "image", data: "aGk=", mimeType: "image/png" },
    ]);
  });

  it("get_attachment maps not found to the shared text", async () => {
    loadAttachmentContentForMcp.mockRejectedValue(notFoundErr());
    const c = await connectTestClient();
    const r = await c.callTool({ name: "get_attachment", arguments: { attachmentId: "nope" } });
    expect(r.isError).toBe(true);
    expect((r.content as { text: string }[])[0].text).toBe("Not found, or you don't have access to it.");
  });

  it("get_wishlist maps ideas with votes", async () => {
    itemFindMany.mockResolvedValue([
      {
        id: "i1",
        title: "Visit the aquarium",
        category: "ACTIVITY",
        notes: "Pre-book",
        link: "https://example.com",
        votes: [{ level: "MUST", user: traveller("u2", "Priya") }],
      },
    ]);
    const c = await connectTestClient();
    const r = await c.callTool({ name: "get_wishlist", arguments: { tripId: TRIP_ID } });
    expect(r.isError).toBeFalsy();
    expect(JSON.parse((r.content as { text: string }[])[0].text)).toEqual({
      ideas: [
        {
          id: "i1",
          title: "Visit the aquarium",
          category: "ACTIVITY",
          notes: "Pre-book",
          link: "https://example.com",
          votes: [{ traveller: "Priya", level: "MUST" }],
        },
      ],
    });
    expect(itemFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ forkId: null, stopId: null, date: null }) }),
    );
  });

  it("get_notes maps author to a display name", async () => {
    noteFindMany.mockResolvedValue([
      {
        id: "n1",
        targetType: "STOP",
        targetId: "s1",
        body: "Great view",
        createdAt: new Date("2026-02-01T00:00:00Z"),
        author: traveller("u2", "Priya"),
      },
    ]);
    const c = await connectTestClient();
    const r = await c.callTool({ name: "get_notes", arguments: { tripId: TRIP_ID } });
    expect(JSON.parse((r.content as { text: string }[])[0].text)).toEqual({
      notes: [
        {
          id: "n1",
          targetType: "STOP",
          targetId: "s1",
          body: "Great view",
          author: "Priya",
          createdAt: "2026-02-01T00:00:00.000Z",
        },
      ],
    });
  });

  it("get_reminders passes fromDate through, defaulting to today", async () => {
    listRemindersForTrip.mockResolvedValue([
      reminderItem({ id: "r1", title: "Buy visa", date: "2026-03-01", notes: "Apply online", itemId: "i1", itemTitle: "Visa office" }),
    ]);
    const c = await connectTestClient();
    const r = await c.callTool({ name: "get_reminders", arguments: { tripId: TRIP_ID, fromDate: "2026-03-01" } });
    expect(listRemindersForTrip).toHaveBeenCalledWith(TRIP_ID, "2026-03-01", { includeDismissed: undefined });
    expect(JSON.parse((r.content as { text: string }[])[0].text)).toEqual([
      reminderItem({ id: "r1", title: "Buy visa", date: "2026-03-01", notes: "Apply online", itemId: "i1", itemTitle: "Visa office" }),
    ]);
  });

  it("get_reminders passes includeDismissed through", async () => {
    listRemindersForTrip.mockResolvedValue([]);
    const c = await connectTestClient();
    await c.callTool({ name: "get_reminders", arguments: { tripId: TRIP_ID, fromDate: "2026-03-01", includeDismissed: true } });
    expect(listRemindersForTrip).toHaveBeenCalledWith(TRIP_ID, "2026-03-01", { includeDismissed: true });
  });

  it("get_checklists sorts each kind and includes templates", async () => {
    checklistItemFindMany.mockResolvedValue([
      { id: "c2", kind: "PACKING", text: "Socks", done: false, dueDate: null, sortOrder: 1, buy: null },
      { id: "c1", kind: "PRETRIP", text: "Book flights", done: true, dueDate: "2026-01-01", sortOrder: 0, buy: null },
      { id: "c3", kind: "SHOPPING", text: "Sunscreen", done: false, dueDate: null, sortOrder: 0, buy: "NEEDED" },
    ]);
    listTemplates.mockResolvedValue([{ id: "t1", name: "Beach", itemCount: 5 }]);
    const c = await connectTestClient();
    const r = await c.callTool({ name: "get_checklists", arguments: { tripId: TRIP_ID } });
    expect(JSON.parse((r.content as { text: string }[])[0].text)).toEqual({
      pretrip: [{ id: "c1", text: "Book flights", done: true, dueDate: "2026-01-01", buyState: null, owner: null, packedBy: null, assignedTo: null }],
      packing: [{ id: "c2", text: "Socks", done: false, dueDate: null, buyState: null, owner: null, packedBy: null, assignedTo: null }],
      shopping: [{ id: "c3", text: "Sunscreen", done: false, dueDate: null, buyState: "NEEDED", owner: null, packedBy: null, assignedTo: null }],
      templates: [{ id: "t1", name: "Beach", itemCount: 5 }],
    });
  });

  it("get_checklists in a Private trip filters to Shared and own, and names owner and packer", async () => {
    loadPackingViewer.mockResolvedValue({ userId: "u1", open: false });
    const traveller = (id: string, name: string) => ({ id, name, image: null });
    checklistItemFindMany.mockResolvedValue([
      { id: "p1", kind: "PACKING", text: "Tent", done: true, dueDate: null, sortOrder: 0, buy: null, ownerId: null, owner: null, packedBy: traveller("u2", "Sam"), assignedTo: null },
      { id: "p2", kind: "PACKING", text: "Hat", done: false, dueDate: null, sortOrder: 1, buy: null, ownerId: "u1", owner: traveller("u1", "Cam"), packedBy: null, assignedTo: null },
    ]);
    listTemplates.mockResolvedValue([]);
    const c = await connectTestClient();
    const r = await c.callTool({ name: "get_checklists", arguments: { tripId: TRIP_ID } });
    expect(loadPackingViewer).toHaveBeenCalledWith(TRIP_ID, "u1");
    expect(checklistItemFindMany.mock.calls.at(-1)![0].where).toEqual({
      tripId: TRIP_ID,
      OR: [{ kind: { not: "PACKING" } }, { ownerId: null }, { ownerId: "u1" }],
    });
    expect(JSON.parse((r.content as { text: string }[])[0].text).packing).toEqual([
      { id: "p1", text: "Tent", done: true, dueDate: null, buyState: null, owner: null, packedBy: "Sam", assignedTo: null },
      { id: "p2", text: "Hat", done: false, dueDate: null, buyState: null, owner: { id: "u1", name: "Cam" }, packedBy: null, assignedTo: null },
    ]);
  });

  it("get_activity maps rows to headline/who/via, newest first and respects limit", async () => {
    activityFindMany.mockResolvedValue([
      {
        verb: "CREATED",
        entityType: "STOP",
        entityLabel: "Rome",
        source: "CLAUDE",
        createdAt: new Date("2026-02-02T00:00:00Z"),
        actor: traveller("u2", "Priya"),
      },
    ]);
    const c = await connectTestClient();
    const r = await c.callTool({ name: "get_activity", arguments: { tripId: TRIP_ID, limit: 10 } });
    expect(activityFindMany).toHaveBeenCalledWith(expect.objectContaining({ take: 10, orderBy: { createdAt: "desc" } }));
    expect(JSON.parse((r.content as { text: string }[])[0].text)).toEqual([
      { at: "2026-02-02T00:00:00.000Z", who: "Priya", what: "added the Rome stop", via: "via Claude" },
    ]);
  });

  it("get_activity shows a summary payload's sentence, not the generic headline", async () => {
    activityFindMany.mockResolvedValue([
      {
        verb: "UPDATED",
        entityType: "CHECKLIST_ITEM",
        entityLabel: "Travel insurance",
        changes: { summary: "ticked off Travel insurance" },
        source: null,
        createdAt: new Date("2026-02-02T00:00:00Z"),
        actor: traveller("u2", "Priya"),
      },
    ]);
    const c = await connectTestClient();
    const r = await c.callTool({ name: "get_activity", arguments: { tripId: TRIP_ID, limit: 10 } });
    expect(JSON.parse((r.content as { text: string }[])[0].text)).toEqual([
      { at: "2026-02-02T00:00:00.000Z", who: "Priya", what: "ticked off Travel insurance", via: null },
    ]);
  });

  it("get_activity defaults limit to 50 and via is null for app-made changes", async () => {
    activityFindMany.mockResolvedValue([
      {
        verb: "UPDATED",
        entityType: "ITEM",
        entityLabel: "Dinner",
        source: null,
        createdAt: new Date("2026-02-02T00:00:00Z"),
        actor: traveller("u2", "Priya"),
      },
    ]);
    const c = await connectTestClient();
    await c.callTool({ name: "get_activity", arguments: { tripId: TRIP_ID } });
    expect(activityFindMany).toHaveBeenCalledWith(expect.objectContaining({ take: 50 }));
  });

  it("list_globe_markers maps marker fields and requires globe access, not trip access", async () => {
    markerFindMany.mockResolvedValue([
      {
        id: "m1",
        title: "Eiffel Tower",
        category: "SIGHT",
        note: "Go at night",
        link: null,
        timing: "spring",
        city: "Paris",
        country: "France",
        countryCode: "fr",
      },
    ]);
    const c = await connectTestClient();
    const r = await c.callTool({ name: "list_globe_markers", arguments: {} });
    expect(requireTripAccess).not.toHaveBeenCalled();
    expect(requireGlobeAccess).toHaveBeenCalled();
    expect(JSON.parse((r.content as { text: string }[])[0].text)).toEqual({
      markers: [
        { id: "m1", name: "Eiffel Tower", category: "SIGHT", town: "Paris", countryCode: "fr", when: "spring", note: "Go at night", link: null },
      ],
    });
  });

  describe("a non-member's trip id reads as not found, not data", () => {
    const tripScopedTools: [string, Record<string, unknown>][] = [
      ["get_trip_plan", { tripId: TRIP_ID }],
      ["get_wishlist", { tripId: TRIP_ID }],
      ["get_notes", { tripId: TRIP_ID }],
      ["get_reminders", { tripId: TRIP_ID }],
      ["get_checklists", { tripId: TRIP_ID }],
      ["get_activity", { tripId: TRIP_ID }],
      ["list_costs", { tripId: TRIP_ID }],
      ["list_attachments", { tripId: TRIP_ID }],
      ["get_budget", { tripId: TRIP_ID }],
      ["get_flags", { tripId: TRIP_ID }],
    ];

    it.each(tripScopedTools)("%s", async (name, args) => {
      requireTripAccess.mockRejectedValue(notFoundErr());
      const c = await connectTestClient();
      const r = await c.callTool({ name, arguments: args });
      expect(r.isError).toBe(true);
      expect((r.content as { text: string }[])[0].text).toBe("Not found, or you don't have access to it.");
    });
  });
});

describe("narrow reads (F7)", () => {
  const text = (r: unknown) => (r as { content: { text: string }[] }).content[0].text;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("registers the five narrow reads as read-only", async () => {
    const c = await connectTestClient();
    const { tools } = await c.listTools();
    for (const name of ["get_stop", "get_item", "get_transport", "get_accommodation", "get_day"]) {
      const t = tools.find((x) => x.name === name);
      expect(t, name).toBeDefined();
      expect(t!.annotations?.readOnlyHint).toBe(true);
    }
  });

  it.each([
    ["get_stop", { stopId: "s1" }, () => loadStopForMcp, ["s1"]],
    ["get_item", { itemId: "i1" }, () => loadItemForMcp, ["i1"]],
    ["get_transport", { transportId: "t1" }, () => loadTransportForMcp, ["t1"]],
    ["get_accommodation", { accommodationId: "a1" }, () => loadAccommodationForMcp, ["a1"]],
    ["get_day", { tripId: TRIP_ID, date: "2027-06-02" }, () => loadDayForMcp, [TRIP_ID, "2027-06-02"]],
  ] as const)("%s reads through its loader and returns what it read", async (name, args, loader, call) => {
    loader().mockResolvedValue({ id: "row" });
    const c = await connectTestClient();
    const r = await c.callTool({ name, arguments: args });
    expect(r.isError).toBeFalsy();
    expect(loader()).toHaveBeenCalledWith(...call);
    expect(JSON.parse(text(r))).toEqual({ id: "row" });
  });

  it("a refused id (Fork's, hidden Surprise, non-member's, made-up) is NOT_FOUND_TEXT", async () => {
    loadItemForMcp.mockRejectedValue(notFoundErr());
    const c = await connectTestClient();
    const r = await c.callTool({ name: "get_item", arguments: { itemId: "fork-item" } });
    expect(r.isError).toBe(true);
    expect(text(r)).toBe(NOT_FOUND_TEXT);
  });

  it("get_day refuses a malformed date before reading, and passes a date-range refusal through", async () => {
    const c = await connectTestClient();
    expect((await c.callTool({ name: "get_day", arguments: { tripId: TRIP_ID, date: "2027-6-2" } })).isError).toBe(true);
    expect((await c.callTool({ name: "get_day", arguments: { tripId: TRIP_ID, date: "2027-02-30" } })).isError).toBe(true);
    expect(loadDayForMcp).not.toHaveBeenCalled();
    loadDayForMcp.mockResolvedValue({ success: false, errors: { date: ["2027-06-09 is outside the trip, which runs 2027-06-01 to 2027-06-04."] } });
    const r = await c.callTool({ name: "get_day", arguments: { tripId: TRIP_ID, date: "2027-06-09" } });
    expect(r.isError).toBe(true);
    expect(text(r)).toBe("Couldn't do that: date: 2027-06-09 is outside the trip, which runs 2027-06-01 to 2027-06-04.");
  });

  it("get_item's description tells an Item's own notes from the Notes on it", async () => {
    const c = await connectTestClient();
    const { tools } = await c.listTools();
    const d = tools.find((t) => t.name === "get_item")!.description!;
    expect(d).toMatch(/notesOnItem/);
    expect(d).toMatch(/update_thing_to_do/);
    expect(d).toMatch(/add_note/);
  });

  it("get_trip_plan's description points at the narrow reads", async () => {
    const c = await connectTestClient();
    const { tools } = await c.listTools();
    expect(tools.find((t) => t.name === "get_trip_plan")!.description).toMatch(/get_stop, get_item, get_transport, get_accommodation or get_day/);
  });
});
