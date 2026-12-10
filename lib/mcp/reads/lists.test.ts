import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  requireRowAccess: vi.fn(), requireTripAccess: vi.fn(), requireRealPlanRow: vi.fn(), loadSurpriseVisibility: vi.fn(),
  loadPackingViewer: vi.fn(), checklistFindUnique: vi.fn(), checklistFindMany: vi.fn(), itemFindFirst: vi.fn(), voteFindMany: vi.fn(),
}));
vi.mock("@/lib/guards", () => ({ requireRowAccess: m.requireRowAccess, requireTripAccess: m.requireTripAccess }));
vi.mock("@/lib/packing-viewer", () => ({ loadPackingViewer: m.loadPackingViewer }));
vi.mock("../real-plan", () => ({ requireRealPlanRow: m.requireRealPlanRow }));
vi.mock("@/lib/db", () => ({
  db: {
    checklistItem: { findUnique: m.checklistFindUnique, findMany: m.checklistFindMany },
    item: { findFirst: m.itemFindFirst },
    vote: { findMany: m.voteFindMany },
  },
}));
vi.mock("@/lib/surprise-visibility", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/surprise-visibility")>();
  return { ...actual, loadSurpriseVisibility: m.loadSurpriseVisibility };
});

import { NO_SURPRISES } from "@/lib/surprise-visibility";
import { hiddenVisibility, MARKER_WHERE } from "@/test/helpers/surprise-visibility";
import { toChecklistView, loadChecklistItemForMcp, loadChecklistOfItemForMcp, loadVotesForMcp, loadWishlistIdeaForMcp } from "./lists";

const cam = { id: "u1", name: "Cam", displayName: null, email: null, image: null };
const ci = (id: string, sortOrder: number) => ({ id, kind: "PACKING", text: id, done: false, dueDate: null, sortOrder, buy: null, ownerId: null, owner: null, packedBy: null, assignedTo: null });

beforeEach(() => {
  vi.clearAllMocks();
  m.requireRowAccess.mockResolvedValue({ row: { id: "ci-1", tripId: "trip-1", kind: "PACKING" }, user: { id: "u1" } });
  m.loadPackingViewer.mockResolvedValue({ userId: "u1", open: true });
  m.requireRealPlanRow.mockResolvedValue({ tripId: "trip-1" });
  m.requireTripAccess.mockResolvedValue({ user: { id: "u1" }, membership: {} });
  m.loadSurpriseVisibility.mockResolvedValue(NO_SURPRISES);
});

describe("Checklist readers", () => {
  it("toChecklistView gives a PRETRIP item its assignee and a PACKING item none", () => {
    expect(toChecklistView({ ...ci("a", 0), kind: "PRETRIP", assignedTo: cam }).assignedTo).toEqual({ id: "u1", name: "Cam" });
    expect(toChecklistView({ ...ci("b", 0), kind: "PACKING", assignedTo: cam }).assignedTo).toBeNull();
  });

  it("loadChecklistItemForMcp reads one item in get_checklists' shape, plus its list", async () => {
    m.checklistFindUnique.mockResolvedValue({ ...ci("ci-1", 0), buy: "NEEDED" });
    expect(await loadChecklistItemForMcp("ci-1")).toEqual({ id: "ci-1", text: "ci-1", done: false, dueDate: null, buyState: "NEEDED", owner: null, packedBy: null, assignedTo: null, kind: "PACKING" });
    expect(m.requireRowAccess).toHaveBeenCalledWith("checklistItem", "ci-1");
  });

  it("loadChecklistOfItemForMcp reads the item's whole list in its order", async () => {
    m.requireRowAccess.mockResolvedValue({ row: { id: "ci-1", tripId: "trip-1", kind: "PRETRIP", ownerId: null }, user: { id: "u1" } });
    m.checklistFindMany.mockResolvedValue([{ ...ci("b", 1), kind: "PRETRIP" }, { ...ci("a", 0), kind: "PRETRIP" }]);
    const out = await loadChecklistOfItemForMcp("ci-1");
    expect(m.checklistFindMany).toHaveBeenCalledWith(expect.objectContaining({ where: { tripId: "trip-1", kind: "PRETRIP" } }));
    expect(out).toEqual({ kind: "PRETRIP", items: [expect.objectContaining({ id: "a" }), expect.objectContaining({ id: "b" })] });
  });

  it.each([
    ["a personal item reads its owner's list", "u2"],
    ["a Shared item reads Shared", null],
  ])("loadChecklistOfItemForMcp: %s", async (_label, ownerId) => {
    m.requireRowAccess.mockResolvedValue({ row: { id: "ci-1", tripId: "trip-1", kind: "PACKING", ownerId }, user: { id: "u1" } });
    m.checklistFindMany.mockResolvedValue([ci("a", 0)]);
    await loadChecklistOfItemForMcp("ci-1");
    expect(m.checklistFindMany.mock.calls[0][0].where).toEqual({ tripId: "trip-1", kind: "PACKING", ownerId });
  });

  it("loadChecklistOfItemForMcp keeps the Private filter on a Packing list", async () => {
    m.loadPackingViewer.mockResolvedValue({ userId: "u1", open: false });
    m.requireRowAccess.mockResolvedValue({ row: { id: "ci-1", tripId: "trip-1", kind: "PACKING", ownerId: "u1" }, user: { id: "u1" } });
    m.checklistFindMany.mockResolvedValue([]);
    await loadChecklistOfItemForMcp("ci-1");
    expect(m.checklistFindMany.mock.calls[0][0].where).toMatchObject({ ownerId: "u1", OR: expect.any(Array) });
  });
});

describe("Wishlist readers", () => {
  it("loadWishlistIdeaForMcp reads one real-plan idea in get_wishlist's shape", async () => {
    m.itemFindFirst.mockResolvedValue({ id: "i1", title: "Sintra", category: "PLACE", notes: null, link: null, votes: [{ level: "KEEN", user: cam }] });
    expect(await loadWishlistIdeaForMcp("i1")).toEqual({ id: "i1", title: "Sintra", category: "PLACE", notes: null, link: null, votes: [{ traveller: "Cam", level: "KEEN" }] });
    expect(m.requireRealPlanRow).toHaveBeenCalledWith("item", "i1");
    expect(m.itemFindFirst.mock.calls[0][0].where).toMatchObject({ id: "i1", tripId: "trip-1", forkId: null, stopId: null, date: null });
  });

  it("loadWishlistIdeaForMcp carries the Surprise fragment, and a filtered-out idea is notFound", async () => {
    m.loadSurpriseVisibility.mockResolvedValue(hiddenVisibility({ hiddenStopIds: ["s-secret"] }));
    m.itemFindFirst.mockResolvedValue(null);
    await expect(loadWishlistIdeaForMcp("i1")).rejects.toMatchObject({ digest: expect.stringContaining("404") });
    expect(m.itemFindFirst.mock.calls[0][0].where).toMatchObject(MARKER_WHERE.item);
  });

  it("loadVotesForMcp reads the Votes on any real-plan Item", async () => {
    m.voteFindMany.mockResolvedValue([{ level: "MUST", user: cam }]);
    expect(await loadVotesForMcp("i1")).toEqual({ itemId: "i1", votes: [{ traveller: "Cam", level: "MUST" }] });
    expect(m.requireRealPlanRow).toHaveBeenCalledWith("item", "i1");
  });
});

describe("Vote order", () => {
  it("get_wishlist's select and loadVotesForMcp both read Votes oldest first", async () => {
    const { WISHLIST_IDEA_SELECT } = await import("./lists");
    expect(WISHLIST_IDEA_SELECT.votes.orderBy).toEqual({ createdAt: "asc" });
    m.voteFindMany.mockResolvedValue([]);
    await loadVotesForMcp("i1");
    expect(m.voteFindMany).toHaveBeenCalledWith(expect.objectContaining({ where: { itemId: "i1" }, orderBy: { createdAt: "asc" } }));
  });
});
