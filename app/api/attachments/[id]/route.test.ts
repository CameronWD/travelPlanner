import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * GET /api/attachments/:id — the Surprise gate (CONTEXT.md "Surprise", ADR
 * 0051). A file inside a live Surprise is refused to a surprised Traveller
 * exactly as to a non-member (notFound); its planner still gets the bytes.
 * The real lib/surprise-guard runs over a mocked db, so the route is pinned
 * to the actual rule, not to a stub of it. Caching and presign behaviour are
 * covered by app/api/serve-route-caching.test.ts.
 */

const {
  requireUserMock,
  requireTripAccessMock,
  requireGlobeAccessMock,
  attachmentFindUniqueMock,
  stopFindUniqueMock,
  itemFindUniqueMock,
  storageReadMock,
  storageReadStreamMock,
  presignDownloadMock,
} = vi.hoisted(() => ({
  requireUserMock: vi.fn(),
  requireTripAccessMock: vi.fn(),
  requireGlobeAccessMock: vi.fn(),
  attachmentFindUniqueMock: vi.fn(),
  stopFindUniqueMock: vi.fn(),
  itemFindUniqueMock: vi.fn(),
  storageReadMock: vi.fn(),
  storageReadStreamMock: vi.fn(),
  presignDownloadMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("@/lib/guards", () => ({ requireUser: requireUserMock, requireTripAccess: requireTripAccessMock }));
vi.mock("@/lib/globe", () => ({ requireGlobeAccess: requireGlobeAccessMock }));
vi.mock("@/lib/db", () => ({
  db: {
    attachment: { findUnique: attachmentFindUniqueMock },
    stop: { findUnique: stopFindUniqueMock },
    item: { findUnique: itemFindUniqueMock },
  },
}));
vi.mock("@/lib/storage", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/storage")>();
  return {
    ...real,
    getStorage: vi.fn(() => ({
      save: vi.fn(),
      delete: vi.fn(),
      read: storageReadMock,
      readStream: storageReadStreamMock,
      presignDownload: presignDownloadMock,
    })),
  };
});

import { GET } from "./route";

const PLANNER = "u-planner";
const SURPRISED = "u-surprised";

const FILE_IN_SECRET_STOP = {
  id: "a1",
  tripId: "t1",
  globeId: null,
  targetType: "STOP",
  targetId: "s-secret",
  filename: "tickets.pdf",
  mime: "application/pdf",
  storageKey: "trips/t1/tickets.pdf",
};

const SECRET_STOP = {
  id: "s-secret",
  departDate: "2099-01-10", // live: the auto-reveal is far off
  timezone: "UTC",
  surprisePlannerId: PLANNER,
  surpriseForIds: JSON.stringify([SURPRISED]),
  surpriseRevealedAt: null,
};

function as(userId: string) {
  requireUserMock.mockResolvedValue({ id: userId });
  requireTripAccessMock.mockResolvedValue({ user: { id: userId }, membership: { role: "member" } });
}

function get(query = "") {
  return GET(new NextRequest(`http://test.local/api/attachments/a1${query}`), { params: Promise.resolve({ id: "a1" }) });
}

beforeEach(() => {
  vi.clearAllMocks();
  attachmentFindUniqueMock.mockResolvedValue(FILE_IN_SECRET_STOP);
  stopFindUniqueMock.mockResolvedValue(SECRET_STOP);
  storageReadMock.mockResolvedValue(Buffer.from("pdf"));
  presignDownloadMock.mockResolvedValue(null);
});

describe("GET /api/attachments/:id — Surprise", () => {
  it("reads the attachment's target so the gate can find its Surprise", async () => {
    as(PLANNER);
    await get();
    expect(attachmentFindUniqueMock).toHaveBeenCalledWith({
      where: { id: "a1" },
      select: expect.objectContaining({ targetType: true, targetId: true }),
    });
  });

  it("refuses a surprised Traveller with notFound, after the Trip access check, without reading the bytes", async () => {
    as(SURPRISED);
    await expect(get()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(requireTripAccessMock).toHaveBeenCalledWith("t1");
    expect(stopFindUniqueMock).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "s-secret" } }));
    expect(storageReadMock).not.toHaveBeenCalled();
  });

  it("serves the planner the file", async () => {
    as(PLANNER);
    const res = await get();
    expect(res.status).toBe(200);
    expect(storageReadMock).toHaveBeenCalledWith("trips/t1/tickets.pdf");
  });

  it("serves a Traveller the Surprise is not for", async () => {
    as("u-other");
    const res = await get();
    expect(res.status).toBe(200);
  });

  it("a Globe attachment skips the Trip and Surprise checks", async () => {
    as(SURPRISED);
    attachmentFindUniqueMock.mockResolvedValue({ ...FILE_IN_SECRET_STOP, tripId: null, globeId: "g1", targetType: "MARKER", targetId: "m1" });
    requireGlobeAccessMock.mockResolvedValue({ globe: { id: "g1" } });
    const res = await get();
    expect(res.status).toBe(200);
    expect(requireTripAccessMock).not.toHaveBeenCalled();
    expect(stopFindUniqueMock).not.toHaveBeenCalled();
  });
});

describe("GET /api/attachments/:id?offline=1 — saved for offline as bytes (spec A2)", () => {
  beforeEach(() => {
    presignDownloadMock.mockResolvedValue("https://signed.example/tickets.pdf");
    storageReadStreamMock.mockResolvedValue(new Response("pdf-bytes").body);
  });

  it("an ordinary open still redirects to storage", async () => {
    as(PLANNER);
    const res = await get();
    expect(res.status).toBe(302);
  });

  it("?offline=1 serves bytes", async () => {
    as(PLANNER);
    attachmentFindUniqueMock.mockResolvedValue({ ...FILE_IN_SECRET_STOP, size: 9 });
    const res = await get("?offline=1");
    expect(res.status).toBe(200);
    expect(res.headers.get("Location")).toBeNull();
    expect(res.headers.get("Content-Length")).toBe("9");
    expect(await res.text()).toBe("pdf-bytes");
    expect(storageReadStreamMock).toHaveBeenCalledWith("trips/t1/tickets.pdf");
    expect(attachmentFindUniqueMock).toHaveBeenCalledWith({
      where: { id: "a1" },
      select: expect.objectContaining({ size: true }),
    });
  });

  it("?offline=1 still refuses a non-member", async () => {
    as("u-outsider");
    requireTripAccessMock.mockRejectedValue(new Error("NEXT_NOT_FOUND"));
    await expect(get("?offline=1")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(storageReadStreamMock).not.toHaveBeenCalled();
    expect(presignDownloadMock).not.toHaveBeenCalled();
  });

  it("?offline=1 still refuses a surprised Traveller", async () => {
    as(SURPRISED);
    await expect(get("?offline=1")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(storageReadStreamMock).not.toHaveBeenCalled();
  });
});

describe("GET /api/attachments/:id?size=sm — the small copy of a Journal photo", () => {
  const JOURNAL_PHOTO = {
    ...FILE_IN_SECRET_STOP,
    targetType: "JOURNAL",
    targetId: "2026-06-01",
    filename: "beach.jpg",
    mime: "image/jpeg",
    storageKey: "trips/t1/beach.jpg",
    smallKey: "k-sm",
  };

  beforeEach(() => {
    attachmentFindUniqueMock.mockResolvedValue(JOURNAL_PHOTO);
    as("u-other");
  });

  it("selects smallKey", async () => {
    await get("?size=sm");
    expect(attachmentFindUniqueMock).toHaveBeenCalledWith({
      where: { id: "a1" },
      select: expect.objectContaining({ smallKey: true }),
    });
  });

  it("serves the small copy as webp", async () => {
    const res = await get("?size=sm");
    expect(storageReadMock).toHaveBeenCalledWith("k-sm");
    expect(res.headers.get("Content-Type")).toBe("image/webp");
  });

  it("saved for offline, the small copy's bytes carry no length taken from the full photo", async () => {
    attachmentFindUniqueMock.mockResolvedValue({ ...JOURNAL_PHOTO, size: 5_000_000 });
    storageReadStreamMock.mockResolvedValue(new Response("sm-bytes").body);
    const res = await get("?size=sm&offline=1");
    expect(storageReadStreamMock).toHaveBeenCalledWith("k-sm");
    expect(res.headers.get("Content-Length")).toBeNull();
    expect(await res.text()).toBe("sm-bytes");
  });

  it("serves the full photo when there is no small copy", async () => {
    attachmentFindUniqueMock.mockResolvedValue({ ...JOURNAL_PHOTO, smallKey: null });
    const res = await get("?size=sm");
    expect(storageReadMock).toHaveBeenCalledWith("trips/t1/beach.jpg");
    expect(res.headers.get("Content-Type")).toBe("image/jpeg");
  });

  it("serves the full photo without the param", async () => {
    await get();
    expect(storageReadMock).toHaveBeenCalledWith("trips/t1/beach.jpg");
  });

  it("serves the small copy of a Snack photo as webp", async () => {
    attachmentFindUniqueMock.mockResolvedValue({ ...JOURNAL_PHOTO, targetType: "SNACK", targetId: "snack-1" });
    const res = await get("?size=sm");
    expect(storageReadMock).toHaveBeenCalledWith("k-sm");
    expect(res.headers.get("Content-Type")).toBe("image/webp");
  });

  it("serves a Snack photo in full without the param, and when it has no small copy", async () => {
    attachmentFindUniqueMock.mockResolvedValue({ ...JOURNAL_PHOTO, targetType: "SNACK", targetId: "snack-1" });
    await get();
    expect(storageReadMock).toHaveBeenLastCalledWith("trips/t1/beach.jpg");
    attachmentFindUniqueMock.mockResolvedValue({ ...JOURNAL_PHOTO, targetType: "SNACK", targetId: "snack-1", smallKey: null });
    const res = await get("?size=sm");
    expect(storageReadMock).toHaveBeenLastCalledWith("trips/t1/beach.jpg");
    expect(res.headers.get("Content-Type")).toBe("image/jpeg");
  });

  it("serves the small copy of an Item photo as webp, and the full photo when it has none", async () => {
    itemFindUniqueMock.mockResolvedValue({ id: "i1", stopId: null, date: null, surprisePlannerId: null, surpriseForIds: null, surpriseRevealedAt: null, stop: null });
    attachmentFindUniqueMock.mockResolvedValue({ ...JOURNAL_PHOTO, targetType: "ITEM", targetId: "i1" });
    const res = await get("?size=sm");
    expect(storageReadMock).toHaveBeenLastCalledWith("k-sm");
    expect(res.headers.get("Content-Type")).toBe("image/webp");

    attachmentFindUniqueMock.mockResolvedValue({ ...JOURNAL_PHOTO, targetType: "ITEM", targetId: "i1", smallKey: null });
    const full = await get("?size=sm");
    expect(storageReadMock).toHaveBeenLastCalledWith("trips/t1/beach.jpg");
    expect(full.headers.get("Content-Type")).toBe("image/jpeg");
  });

  it("serves a file that is not a Journal photo in full even when it has a small key", async () => {
    attachmentFindUniqueMock.mockResolvedValue({ ...JOURNAL_PHOTO, targetType: "STOP", targetId: "s1" });
    stopFindUniqueMock.mockResolvedValue({ ...SECRET_STOP, surprisePlannerId: null, surpriseForIds: null });
    const res = await get("?size=sm");
    expect(storageReadMock).toHaveBeenCalledWith("trips/t1/beach.jpg");
    expect(res.headers.get("Content-Type")).toBe("image/jpeg");
  });

  it("still refuses a non-member", async () => {
    requireTripAccessMock.mockRejectedValue(new Error("NEXT_NOT_FOUND"));
    await expect(get("?size=sm")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(storageReadMock).not.toHaveBeenCalled();
  });

  it("still refuses a surprised Traveller", async () => {
    attachmentFindUniqueMock.mockResolvedValue({ ...JOURNAL_PHOTO, targetType: "STOP", targetId: "s-secret" });
    as(SURPRISED);
    await expect(get("?size=sm")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(storageReadMock).not.toHaveBeenCalled();
  });
});
