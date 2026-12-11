import { SOMETHING_WENT_WRONG } from "@/components/ui/action-failure";
import type { Route } from "next";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within, fireEvent } from "@testing-library/react";

const begin = vi.hoisted(() => vi.fn());
vi.mock("next/link", async () => (await import("@/test/app-link-mock")).nextLinkMock);
vi.mock("@/components/navigation/navigation-pending", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/navigation/navigation-pending")>()),
  useBeginNavigation: () => begin,
}));
import userEvent from "@testing-library/user-event";

const setAttachmentTitle = vi.fn();
const moveAttachment = vi.fn();
vi.mock("@/server/actions/attachments", () => ({
  get setAttachmentTitle() { return setAttachmentTitle; },
  get moveAttachment() { return moveAttachment; },
  uploadAttachment: vi.fn(),
  deleteAttachment: vi.fn(),
}));
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }), usePathname: () => "/trips/t1/files" }));
vi.mock("@/lib/image-compress", () => ({ compressImage: vi.fn(), oversizeUploadMessage: () => "" }));

import { FilesIndex } from "./files-index";
import type { AttachmentView } from "./attachment-list";

const base = { mime: "application/pdf", size: 1024, url: "/api/attachments/x", uploadedById: "u1", createdAt: new Date("2026-10-01T00:00:00Z") };
const tripFile: AttachmentView = { ...base, id: "f-trip", filename: "trip.pdf", title: null, owner: null };
const itemFile: AttachmentView = { ...base, id: "f-item", targetId: "i1", filename: "ticket.pdf", title: "Colosseum ticket", owner: { label: "Colosseum", href: "/trips/t1/day/2026-12-05" as Route } };
const stopFile: AttachmentView = { ...base, id: "f-stop", filename: "rome.pdf", title: null, owner: { label: "Rome", href: "/trips/t1/plan#open=s1" as Route } };
const moveTargets = [
  { label: "Trip", options: [{ value: "TRIP", label: "Whole trip", target: { type: "TRIP" as const } }] },
  { label: "Stops", options: [{ value: "STOP:s1", label: "Rome", target: { type: "STOP" as const, id: "s1" } }] },
  { label: "Things to do", options: [{ value: "ITEM:i2", label: "Gelato", target: { type: "ITEM" as const, id: "i2" } }] },
];
const photoFile: AttachmentView = { ...itemFile, id: "f-photo", filename: "photo.jpg", title: null, movable: false };
const toAdd = [
  { kind: "TRANSPORT" as const, id: "t1", label: "Rome → Paris", href: "/trips/t1/plan#open=s1" as Route },
  { kind: "ITEM" as const, id: "i9", label: "Louvre", href: "/trips/t1/day/2026-12-06" as Route },
];

beforeEach(() => {
  setAttachmentTitle.mockReset().mockResolvedValue({ success: true });
  moveAttachment.mockReset().mockResolvedValue({ success: true });
  refresh.mockReset();
});

const romeStops = [
  { id: "s1", name: "Rome", arriveDate: "2026-12-05", sortOrder: 0 },
  { id: "s2", name: "Florence", arriveDate: "2026-12-08", sortOrder: 1 },
];
const place = (targetType: "ITEM" | "TRANSPORT" | "STOP", stopId: string | null, date: string | null) => ({ targetType, stopId, date });

function renderIndex(extra: { toAdd?: typeof toAdd; today?: string | null } = {}) {
  return render(
    <FilesIndex
      tripId="t1"
      tripAttachments={[tripFile]}
      toAdd={extra.toAdd ?? []}
      sections={[
        { type: "ITEM", label: "Things to do", attachments: [itemFile, photoFile] },
        { type: "STOP", label: "Stops", attachments: [stopFile] },
      ]}
      moveTargets={moveTargets}
      stops={romeStops}
      today={extra.today ?? null}
    />,
  );
}

function renderPlaced(today: string | null, toAddRows: typeof toAdd = []) {
  const train: AttachmentView = { ...base, id: "f-train", filename: "train.pdf", title: null, owner: { label: "Rome → Florence", href: "/trips/t1/plan#open=s1" as Route }, place: place("TRANSPORT", "s1", "2026-12-08") };
  const tour: AttachmentView = { ...base, id: "f-tour", filename: "tour.pdf", title: "Forum tour", owner: { label: "Forum", href: "/trips/t1/day/2026-12-06" as Route }, place: place("ITEM", "s1", "2026-12-06") };
  const wish: AttachmentView = { ...base, id: "f-wish", filename: "wish.pdf", title: null, owner: { label: "Someday", href: "/trips/t1/wishlist" as Route }, place: place("ITEM", null, null) };
  return render(
    <FilesIndex
      tripId="t1"
      tripAttachments={[tripFile]}
      toAdd={toAddRows}
      sections={[{ type: "ITEM", label: "Things to do", attachments: [tour, wish] }, { type: "TRANSPORT", label: "Transport", attachments: [train] }]}
      moveTargets={moveTargets}
      stops={romeStops}
      today={today}
    />,
  );
}

describe("FilesIndex", () => {
  it("renames a file through the dialog; the action's revalidation redraws (spec 2026-10-06 §J)", async () => {
    renderIndex();
    await userEvent.click(screen.getByRole("button", { name: "Rename rome.pdf" }));
    const dialog = await screen.findByRole("dialog", { name: "Rename file" });
    const field = within(dialog).getByLabelText("Title");
    await userEvent.clear(field);
    await userEvent.type(field, "Rome hotel voucher");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(setAttachmentTitle).toHaveBeenCalledWith("f-stop", "Rome hotel voucher");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("offers Move on every file except an Item photo", () => {
    renderIndex();
    expect(screen.getByRole("button", { name: "Move trip.pdf" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Move Colosseum ticket" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Move rome.pdf" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Move photo.jpg" })).toBeNull();
  });

  it("Move calls moveAttachment with the chosen target", async () => {
    renderIndex();
    await userEvent.click(screen.getByRole("button", { name: "Move trip.pdf" }));
    const dialog = await screen.findByRole("dialog", { name: "Move file" });
    const select = within(dialog).getByLabelText("Move to") as HTMLSelectElement;
    expect(within(select).getByRole("group", { name: "Stops" })).toBeInTheDocument();
    await userEvent.selectOptions(select, "ITEM:i2");
    await userEvent.click(within(dialog).getByRole("button", { name: "Move" }));
    expect(moveAttachment).toHaveBeenCalledWith("f-trip", { type: "ITEM", id: "i2" });
  });

  it("shows the Move refusal inside the dialog and keeps it open", async () => {
    moveAttachment.mockResolvedValue({ success: false, errors: { _: ["Remove it as the photo first."] } });
    renderIndex();
    await userEvent.click(screen.getByRole("button", { name: "Move trip.pdf" }));
    const dialog = await screen.findByRole("dialog", { name: "Move file" });
    await userEvent.selectOptions(within(dialog).getByLabelText("Move to"), "TRIP");
    await userEvent.click(within(dialog).getByRole("button", { name: "Move" }));
    expect(await within(dialog).findByText("Remove it as the photo first.")).toBeInTheDocument();
  });

  it("shows SOMETHING_WENT_WRONG inside the dialog when the Move action throws", async () => {
    moveAttachment.mockRejectedValue(new Error("not found"));
    renderIndex();
    await userEvent.click(screen.getByRole("button", { name: "Move trip.pdf" }));
    const dialog = await screen.findByRole("dialog", { name: "Move file" });
    await userEvent.selectOptions(within(dialog).getByLabelText("Move to"), "TRIP");
    await userEvent.click(within(dialog).getByRole("button", { name: "Move" }));
    expect(await within(dialog).findByText(SOMETHING_WENT_WRONG)).toBeInTheDocument();
  });

  it("lists Booking confirmations to add above the other groups, one link each", () => {
    renderIndex({ toAdd });
    const heading = screen.getByRole("heading", { name: "Booking confirmations to add" });
    expect(screen.getByRole("link", { name: /Rome → Paris/ })).toHaveAttribute("href", "/trips/t1/plan#open=s1");
    expect(screen.getByRole("link", { name: /Louvre/ })).toHaveAttribute("href", "/trips/t1/day/2026-12-06");
    for (const link of [screen.getByRole("link", { name: /Rome → Paris/ }), screen.getByRole("link", { name: /Louvre/ })]) {
      expect(link).toHaveAttribute("data-slot", "list-row");
    }
    const stopsHeading = screen.getByRole("heading", { name: "Whole trip" });
    expect(heading.compareDocumentPosition(stopsHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("groups files under their Stop in order, Whole trip first, and names each row for its owner above its filename", () => {
    renderPlaced(null);
    const headings = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual(["Whole trip", "Rome"]);
    const rome = screen.getByRole("heading", { name: "Rome" }).parentElement!.parentElement!;
    const lines = within(rome).getAllByRole("listitem")[0].textContent ?? "";
    expect(lines.indexOf("Forum")).toBeLessThan(lines.indexOf("tour.pdf"));
    expect(screen.getByRole("link", { name: "Forum" })).toHaveAttribute("href", "/trips/t1/day/2026-12-06");
  });

  it("lifts files dated today or tomorrow into a first group while travelling", () => {
    renderPlaced("2026-12-07");
    const headings = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual(["Today and tomorrow", "Whole trip", "Rome"]);
  });

  it("filters on owner label, title and filename, case-insensitively", async () => {
    renderPlaced(null);
    const box = screen.getByRole("textbox", { name: "Search files" });
    await userEvent.type(box, "FORUM");
    expect(screen.getByText("tour.pdf")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("train.pdf")).toBeNull());
    await userEvent.clear(box);
    await userEvent.type(box, "train.p");
    expect(screen.getByText("train.pdf")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("tour.pdf")).toBeNull());
  });

  it("offers a chip only for kinds that have files, and a chip narrows the list", async () => {
    renderPlaced(null);
    expect(screen.getByRole("button", { name: "All" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Transport" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Things to do" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Trip" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Accommodation" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Stops" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Transport" }));
    expect(screen.getByText("train.pdf")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("tour.pdf")).toBeNull());
  });

  it("while searching, shows no heading for a group left empty, and says when nothing matches", async () => {
    renderPlaced(null);
    const box = screen.getByRole("textbox", { name: "Search files" });
    await userEvent.type(box, "forum");
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Whole trip" })).toBeNull());
    expect(screen.getByRole("heading", { name: "Rome" })).toBeInTheDocument();
    expect(screen.queryByText("No files match.")).toBeNull();
    await userEvent.clear(box);
    await userEvent.type(box, "nothing like this");
    expect(await screen.findByText("No files match.")).toBeInTheDocument();
    expect(screen.queryAllByRole("heading", { level: 3 })).toEqual([]);
    await userEvent.clear(box);
    expect(screen.getByRole("heading", { name: "Whole trip" })).toBeInTheDocument();
  });

  it("puts Booking confirmations to add first, and last while travelling", () => {
    const { unmount } = renderPlaced(null, toAdd);
    let confirm = screen.getByRole("heading", { name: "Booking confirmations to add" });
    expect(confirm.compareDocumentPosition(screen.getByRole("heading", { name: "Whole trip" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    unmount();
    renderPlaced("2026-12-07", toAdd);
    confirm = screen.getByRole("heading", { name: "Booking confirmations to add" });
    expect(confirm.compareDocumentPosition(screen.getByRole("heading", { name: "Rome" })) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
  });

  it("with no files shows no search or chips, only the upload tile", () => {
    render(<FilesIndex tripId="t1" tripAttachments={[]} sections={[]} moveTargets={[]} toAdd={[]} stops={[]} today={null} />);
    expect(screen.queryByRole("textbox", { name: "Search files" })).toBeNull();
    expect(screen.queryByRole("button", { name: "All" })).toBeNull();
  });

  it("shows no confirmations heading when there is nothing to add", () => {
    renderIndex();
    expect(screen.queryByRole("heading", { name: "Booking confirmations to add" })).toBeNull();
  });

  it("shows the action's error inside the dialog and keeps it open", async () => {
    setAttachmentTitle.mockResolvedValue({ success: false, errors: { _: ["Title must be 120 characters or fewer."] } });
    renderIndex();
    await userEvent.click(screen.getByRole("button", { name: "Rename trip.pdf" }));
    const dialog = await screen.findByRole("dialog", { name: "Rename file" });
    await userEvent.type(within(dialog).getByLabelText("Title"), "x");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByText("Title must be 120 characters or fewer.")).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("FilesIndex: a confirmation row to a day (perf batch 3)", () => {
  it("opens the day through AppLink, so the tap is reported, and does not prefetch it", async () => {
    begin.mockClear();
    renderIndex({ toAdd });
    const link = screen.getByRole("link", { name: /Louvre/ });
    expect(link).toHaveAttribute("data-prefetch", "false");
    expect(link.getAttribute("href")).toMatch(/\/day\/\d{4}-\d{2}-\d{2}/);
    fireEvent.click(link);
    expect(begin).toHaveBeenCalledWith(link.getAttribute("href"));
  });
});
