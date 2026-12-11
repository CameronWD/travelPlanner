import { describe, it, expect, vi, beforeEach } from "vitest";

// files/page.tsx is an async server component with DB calls.
// We test the section-header class constant to assert Space Grotesk is applied.

vi.mock("next/navigation", () => ({ notFound: vi.fn() }));
vi.mock("@/lib/db", () => ({
  db: {
    attachment: { findMany: vi.fn().mockResolvedValue([]), aggregate: vi.fn().mockResolvedValue({ _sum: { size: 0 } }) },
    item: { findMany: vi.fn().mockResolvedValue([]) },
    stop: { findMany: vi.fn().mockResolvedValue([]) },
    transport: { findMany: vi.fn().mockResolvedValue([]) },
    accommodation: { findMany: vi.fn().mockResolvedValue([]) },
  },
}));
const loadNeedingMock = vi.hoisted(() => vi.fn().mockResolvedValue([]));
vi.mock("@/lib/booking-confirmations-loader", () => ({ loadBookingConfirmationsNeeding: loadNeedingMock }));
vi.mock("@/lib/guards", () => ({ requireTripAccess: vi.fn(async () => ({ user: { id: "u-viewer" }, membership: { role: "member" } })) }));
// Surprise (ADR 0051): the page asks the visibility loader and spreads its
// fragments into its own queries; the loader itself is tested on its own.
const { loadSurpriseVisibilityMock } = vi.hoisted(() => ({ loadSurpriseVisibilityMock: vi.fn() }));
vi.mock("@/lib/surprise-visibility", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/surprise-visibility")>();
  return { ...actual, loadSurpriseVisibility: loadSurpriseVisibilityMock };
});
vi.mock("@/lib/trip-shell-reads", () => ({ readTripShell: vi.fn(async () => ({ name: "Christmas in Europe", members: [], startDate: null, endDate: null, homeTimezone: null, stops: [] })) }));
vi.mock("@/lib/trip-slug-read", () => ({ tripSlugFor: async (id: string) => id }));
vi.mock("@/components/trip/trip-header-trailing", () => ({ TripHeaderTrailing: () => <div data-testid="trip-header-trailing" /> }));
vi.mock("@/lib/enums", () => ({
  TARGET_TYPES: ["TRIP", "STOP", "ITEM", "TRANSPORT", "ACCOMMODATION", "JOURNAL", "MARKER"],
  TargetType: {},
}));
vi.mock("@/components/ui/empty-state", () => ({
  EmptyState: ({ title, tone }: { title: string; tone?: string }) => (
    <div data-testid="empty-state" data-tone={tone}>{title}</div>
  ),
}));
type MockFile = { id: string; filename: string; owner?: { label: string; href: string | null } | null };
function MockList({ attachments, testId }: { attachments: MockFile[]; testId: string }) {
  return (
    <ul data-testid={testId}>
      {attachments.map((a) => (
        <li key={a.id}>
          {a.filename}
          {a.owner ? (a.owner.href ? <a href={a.owner.href}>{a.owner.label}</a> : <span>{a.owner.label}</span>) : null}
        </li>
      ))}
    </ul>
  );
}
const filesIndexProps = vi.hoisted(() => vi.fn());
vi.mock("@/components/trip/files-index", () => ({
  FilesIndex: (props: { tripAttachments: MockFile[]; sections: Array<{ type: string; label: string; attachments: MockFile[] }> }) => {
    filesIndexProps(props);
    const { tripAttachments, sections } = props;
    return (
    <div>
      <MockList attachments={tripAttachments} testId="list-TRIP" />
      {sections.map((s) => (
        <div key={s.type}>
          <h3>{s.label}</h3>
          <MockList attachments={s.attachments} testId={`list-${s.type}`} />
        </div>
      ))}
    </div>
    );
  },
}));
const loadFileOwnersMock = vi.hoisted(() => vi.fn().mockResolvedValue(new Map()));
vi.mock("@/lib/files-index-loader", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/files-index-loader")>();
  return { ...real, loadFileOwners: loadFileOwnersMock };
});

import { render, screen } from "@testing-library/react";

const { default: FilesPage, FILES_SECTION_HEADER_CLASS } = await import("./page");
const { NO_SURPRISES } = await import("@/lib/surprise-visibility");
const { hiddenVisibility, MARKER_WHERE } = await import("@/test/helpers/surprise-visibility");

beforeEach(() => {
  loadSurpriseVisibilityMock.mockResolvedValue(NO_SURPRISES);
});

describe("Files page section-header typography", () => {
  it("section-header label carries font-display (Space Grotesk) class", () => {
    expect(FILES_SECTION_HEADER_CLASS).toContain("font-display");
  });

  it("section-header label carries font-bold", () => {
    expect(FILES_SECTION_HEADER_CLASS).toContain("font-bold");
  });
});

describe("Files kit shape (Task 14)", () => {
  it("section label uses the kit Label type", () => {
    expect(FILES_SECTION_HEADER_CLASS).toContain("text-label");
  });

  it("no files at all renders the EmptyState (sun tile, as the kit's Files hub tile)", async () => {
    render(await FilesPage({ params: Promise.resolve({ tripId: "t1" }) }));
    expect(screen.getByRole("heading", { level: 1, name: "Files" })).toBeInTheDocument();
    const empty = screen.getByTestId("empty-state");
    expect(empty).toHaveTextContent("No files yet");
    expect(empty).toHaveAttribute("data-tone", "sun");
  });

  it("carries the trip name as eyebrow and the bell cluster", async () => {
    render(await FilesPage({ params: Promise.resolve({ tripId: "t1" }) }));
    expect(screen.getByText("Christmas in Europe")).toBeInTheDocument();
    expect(screen.getByTestId("trip-header-trailing")).toBeInTheDocument();
  });

  it("names each file's owner with a link, labels Items as Things to do, and marks a gone owner (removed)", async () => {
    const { db } = await import("@/lib/db");
    (db.attachment.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      { id: "f1", filename: "rome.pdf", title: null, mime: "application/pdf", size: 1, url: "/u/1", targetType: "STOP", targetId: "s-rome", uploadedById: "u1", createdAt: new Date() },
      { id: "f2", filename: "ticket.pdf", title: null, mime: "application/pdf", size: 1, url: "/u/2", targetType: "ITEM", targetId: "i-gone", uploadedById: "u1", createdAt: new Date() },
      { id: "f3", filename: "trip.pdf", title: null, mime: "application/pdf", size: 1, url: "/u/3", targetType: "TRIP", targetId: null, uploadedById: "u1", createdAt: new Date() },
    ]);
    loadFileOwnersMock.mockResolvedValue(new Map([["STOP:s-rome", { label: "Rome", href: "/trips/t1/plan#open=s-rome" }]]));
    render(await FilesPage({ params: Promise.resolve({ tripId: "t1" }) }));
    expect(screen.getByRole("link", { name: "Rome" }).getAttribute("href")).toBe("/trips/t1/plan#open=s-rome");
    expect(screen.getByText("(removed)")).toBeInTheDocument();
    expect(screen.getByText("Things to do")).toBeInTheDocument();
    expect(screen.queryByText("Activities")).toBeNull();
    expect(loadFileOwnersMock).toHaveBeenCalledWith("t1", "t1", [
      { targetType: "STOP", targetId: "s-rome" },
      { targetType: "ITEM", targetId: "i-gone" },
    ], []);
  });
});

describe("Files move targets", () => {
  it("labels Items and Stays with their Stop, and offers Wishlist ideas as their own group", async () => {
    const { db } = await import("@/lib/db");
    const findItems = db.item.findMany as ReturnType<typeof vi.fn>;
    findItems.mockImplementation(async (args: { where: { stopId?: unknown } }) =>
      args.where.stopId === null
        ? [{ id: "w1", title: "Ramen crawl" }]
        : args.where.stopId
          ? [{ id: "i1", title: "Dinner", stop: { name: "Paris" } }]
          : [],
    );
    (db.accommodation.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([{ id: "a1", name: "Hotel Lux", stop: { name: "Paris" } }]);
    render(await FilesPage({ params: Promise.resolve({ tripId: "t1" }) }));
    const targets = (filesIndexProps.mock.lastCall?.[0].moveTargets ?? []) as Array<{ label: string; options: Array<{ label: string }> }>;
    const labels = (g: string) => targets.find((x) => x.label === g)?.options.map((o) => o.label);
    expect(labels("Things to do")).toEqual(["Dinner · Paris"]);
    expect(labels("Stays")).toEqual(["Hotel Lux · Paris"]);
    expect(labels("Wishlist")).toEqual(["Ramen crawl"]);
    findItems.mockReset().mockResolvedValue([]);
    (db.accommodation.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([]);
  });
});

describe("Files — Surprise (CONTEXT.md \"Surprise\", ADR 0051)", () => {
  it("lists no file inside a Surprise the viewer may not see, and offers none of its Items to move a file to", async () => {
    const { db } = await import("@/lib/db");
    loadSurpriseVisibilityMock.mockResolvedValue(hiddenVisibility({ hiddenStopIds: ["s-secret"] }));
    render(await FilesPage({ params: Promise.resolve({ tripId: "t1" }) }));
    expect(loadSurpriseVisibilityMock).toHaveBeenCalledWith("t1", "u-viewer");
    expect(db.attachment.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { tripId: "t1", ...MARKER_WHERE.attachment } }),
    );
    expect(db.item.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { tripId: "t1", forkId: null, stopId: { not: null }, ...MARKER_WHERE.item } }),
    );
    expect(db.stop.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { tripId: "t1", forkId: null, id: { notIn: ["s-secret"] } } }),
    );
  });
});

describe("Files and one booking", () => {
  it("lists a ticket of one booking once, under the Transport it is filed on", async () => {
    const { db } = await import("@/lib/db");
    (db.transport.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      { id: "t1", mode: "FLIGHT", fromStopId: "s1", toStopId: null, depPlace: null, arrPlace: "Bangkok", reference: "DHZU24", depAt: new Date("2030-06-05T03:00:00Z"), arrAt: new Date("2030-06-05T07:00:00Z") },
      { id: "t2", mode: "FLIGHT", fromStopId: null, toStopId: "s2", depPlace: "Bangkok", arrPlace: null, reference: "DHZU24", depAt: new Date("2030-06-05T09:00:00Z"), arrAt: new Date("2030-06-05T20:00:00Z") },
    ]);
    (db.attachment.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      { id: "f1", filename: "eticket.pdf", title: null, mime: "application/pdf", size: 1, url: "/u/1", targetType: "TRANSPORT", targetId: "t2", uploadedById: "u1", createdAt: new Date() },
    ]);
    loadFileOwnersMock.mockResolvedValue(new Map([["TRANSPORT:t2", { label: "Flight Bangkok → Munich", href: null }]]));
    render(await FilesPage({ params: Promise.resolve({ tripId: "t1" }) }));
    expect(screen.getAllByText("eticket.pdf")).toHaveLength(1);
    expect(screen.getByTestId("list-TRANSPORT")).toHaveTextContent("eticket.pdfFlight Bangkok → Munich");
    (db.transport.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([]);
  });
});

describe("Files — order and Surprise", () => {
  it("hands the index only visible Stops in plan order, and the hidden Stop ids to the owner loader", async () => {
    const { db } = await import("@/lib/db");
    loadSurpriseVisibilityMock.mockResolvedValue(hiddenVisibility({ hiddenStopIds: ["s-secret"] }));
    const all = [
      { id: "s-secret", name: "Frankfurt", arriveDate: "2030-06-01", departDate: "2030-06-03", sortOrder: 0 },
      { id: "s2", name: "Florence", arriveDate: "2030-06-08", departDate: "2030-06-10", sortOrder: 1 },
      { id: "s1", name: "Rome", arriveDate: "2030-06-05", departDate: "2030-06-08", sortOrder: 2 },
    ];
    (db.stop.findMany as ReturnType<typeof vi.fn>).mockImplementation(async (args: { where: { id?: { notIn?: string[] } } }) =>
      all.filter((s) => !args.where.id?.notIn?.includes(s.id)),
    );
    (db.attachment.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      { id: "f1", filename: "a.pdf", title: null, mime: "application/pdf", size: 1, url: "/u/1", targetType: "TRANSPORT", targetId: "t1", uploadedById: "u1", createdAt: new Date() },
    ]);
    loadFileOwnersMock.mockClear();
    render(await FilesPage({ params: Promise.resolve({ tripId: "t1" }) }));
    const props = filesIndexProps.mock.lastCall?.[0];
    expect(props.stops.map((s: { name: string }) => s.name)).toEqual(["Rome", "Florence"]);
    expect(JSON.stringify(props)).not.toContain("Frankfurt");
    expect(loadFileOwnersMock.mock.calls.every((c) => (c[3] as string[]).includes("s-secret"))).toBe(true);
    (db.stop.findMany as ReturnType<typeof vi.fn>).mockReset().mockResolvedValue([]);
    (db.attachment.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([]);
  });
});

describe("Files — one owners pass", () => {
  it("calls loadFileOwners once, and builds the owner labels, move-target labels and to-add list from that one map", async () => {
    const { db } = await import("@/lib/db");
    (db.transport.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([{ id: "tr1", fromStopId: null, toStopId: null }]);
    (db.attachment.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      { id: "f1", filename: "rome.pdf", title: null, mime: "application/pdf", size: 1, url: "/u/1", targetType: "STOP", targetId: "s-rome", uploadedById: "u1", createdAt: new Date() },
    ]);
    loadNeedingMock.mockResolvedValue([{ kind: "ACCOMMODATION", id: "a9" }, { kind: "ITEM", id: "i-nolink" }]);
    loadFileOwnersMock.mockClear();
    loadFileOwnersMock.mockResolvedValue(new Map<string, { label: string; href: string | null }>([
      ["STOP:s-rome", { label: "Rome", href: "/trips/t1/plan#open=s-rome" }],
      ["TRANSPORT:tr1", { label: "Flight to Rome", href: "/trips/t1/plan" }],
      ["ACCOMMODATION:a9", { label: "Hotel Nine", href: "/trips/t1/plan#open=s1" }],
      ["ITEM:i-nolink", { label: "No link", href: null }],
    ]));
    render(await FilesPage({ params: Promise.resolve({ tripId: "t1" }) }));
    expect(loadFileOwnersMock).toHaveBeenCalledTimes(1);
    expect(loadFileOwnersMock).toHaveBeenCalledWith("t1", "t1", [
      { targetType: "STOP", targetId: "s-rome" },
      { targetType: "ACCOMMODATION", targetId: "a9" },
      { targetType: "ITEM", targetId: "i-nolink" },
      { targetType: "TRANSPORT", targetId: "tr1" },
    ], []);
    const props = filesIndexProps.mock.lastCall?.[0];
    expect(props.toAdd).toEqual([{ kind: "ACCOMMODATION", id: "a9", label: "Hotel Nine", href: "/trips/t1/plan#open=s1" }]);
    expect(props.moveTargets.find((g: { label: string }) => g.label === "Transport").options.map((o: { label: string }) => o.label)).toEqual(["Flight to Rome"]);
    expect(screen.getByRole("link", { name: "Rome" })).toBeInTheDocument();
    loadNeedingMock.mockResolvedValue([]);
    (db.transport.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    (db.attachment.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([]);
  });
});
