import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BOOKING_IMPORT_MESSAGES as M } from "@/lib/booking-import/messages";
import type { BookingImportResult, ProposalBase } from "@/lib/booking-import/types";

const m = vi.hoisted(() => ({ importBooking: vi.fn(), confirmProposal: vi.fn(), attachImportedBooking: vi.fn() }));
vi.mock("@/server/actions/reminders", () => ({ addReminder: vi.fn(), updateReminder: vi.fn(), deleteReminder: vi.fn() }));
vi.mock("@/server/actions/booking-confirmation", () => ({ setNothingToAttach: vi.fn() }));
vi.mock("@/server/actions/venue-details", () => ({ venueDetailsForPick: vi.fn().mockResolvedValue(null) }));
vi.mock("@/server/actions/drive-time", () => ({ driveTimeForEnds: vi.fn(async () => null) }));
vi.mock("@/server/actions/booking-import", () => ({ importBooking: m.importBooking, confirmProposal: m.confirmProposal, attachImportedBooking: m.attachImportedBooking }));
vi.mock("@/server/actions/attachments", () => ({ uploadAttachment: vi.fn(), deleteAttachment: vi.fn() }));
vi.mock("@/server/actions/costs", () => ({ createCost: vi.fn(), updateCost: vi.fn(), deleteCost: vi.fn() }));
vi.mock("@/server/actions/notes", () => ({ createNote: vi.fn(), deleteNote: vi.fn() }));
vi.mock("@/server/actions/votes", () => ({ upsertVote: vi.fn(), deleteVote: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/" }));
vi.mock("@/lib/image-compress", () => ({ compressImage: async (f: File) => f, oversizeUploadMessage: () => null }));
// The Edit form dialogs' own server actions, so they import without a database.
vi.mock("@/server/actions/transport", () => ({ createTransport: vi.fn(), updateTransport: vi.fn() }));
vi.mock("@/server/actions/accommodation", () => ({ createAccommodation: vi.fn(), updateAccommodation: vi.fn() }));
vi.mock("@/server/actions/items", () => ({ createItem: vi.fn(), updateItem: vi.fn(), deleteItem: vi.fn() }));
vi.mock("@/server/actions/item-photo", () => ({ setItemPhoto: vi.fn(), removeItemPhoto: vi.fn() }));
vi.mock("@/server/actions/stops", () => ({ createStop: vi.fn(), updateStop: vi.fn() }));

import { BookingImportSheet } from "./booking-import-sheet";
vi.mock("@/lib/usage/client", () => ({ recordUsageAction: vi.fn() }));
import { recordUsageAction } from "@/lib/usage/client";

const BASE: Omit<ProposalBase, "clientId"> = { confidence: "high", doubleCheck: [], warnings: [], highlight: [], missing: [], duplicateOf: null, blocked: null };
const RESULT: BookingImportResult = {
  success: true,
  partial: false,
  context: { homeName: "Brisbane", homeTimezone: "Australia/Brisbane", homeCurrency: "AUD", stops: [] },
  proposals: [
    { ...BASE, clientId: "s1", kind: "stop", input: { mode: "scheduled", name: "Lisbon", timezone: "Europe/Lisbon", arriveDate: "2026-12-02", departDate: "2026-12-15" } },
    { ...BASE, clientId: "p1", kind: "transport", input: { mode: "FLIGHT", depIsHome: true, depAt: "2026-12-01T10:00", toStopId: "proposed:s1", arrAt: "2026-12-02T07:15", reference: "QX7P2M" } },
    { ...BASE, clientId: "p2", kind: "accommodation", input: { stopId: "proposed:s1", name: "Casa do Rio Lisboa", checkIn: "2026-12-02", checkOut: "2026-12-08" } },
  ],
};

function open() {
  return render(<BookingImportSheet tripId="trip-1" forkId="fork-1" open onOpenChange={vi.fn()} />);
}
async function pasteAndRead(text = "Flight SK101") {
  await userEvent.type(screen.getByLabelText("Or paste the booking text"), text);
  await userEvent.click(screen.getByRole("button", { name: "Read booking" }));
}

beforeEach(() => {
  vi.clearAllMocks();
  m.importBooking.mockResolvedValue(RESULT);
  m.confirmProposal.mockResolvedValue({ success: true, createdId: "t-new", createdStops: { s1: "stop-new" } });
  m.attachImportedBooking.mockResolvedValue({ success: true, id: "att-1" });
});

describe("BookingImportSheet", () => {
  it("keeps Read booking in the dialog footer beside a Cancel, and it still submits", async () => {
    open();
    expect(screen.getByRole("heading", { name: "Import a Booking" })).toBeInTheDocument();
    const read = screen.getByRole("button", { name: "Read booking" });
    const footer = read.closest('[data-slot="dialog-footer"]') as HTMLElement;
    expect(footer).not.toBeNull();
    expect(within(footer).getByRole("button", { name: "Cancel" })).toBeInTheDocument();
    expect(footer.className).toContain("mt-4");
    await pasteAndRead("Flight SK101");
    expect(m.importBooking).toHaveBeenCalledTimes(1);
  });

  it("sends pasted text with the trip and the plan being viewed, then groups the Proposals under a New stop", async () => {
    open();
    await pasteAndRead();
    const fd = m.importBooking.mock.calls[0][0] as FormData;
    expect([fd.get("tripId"), fd.get("forkId"), fd.get("text"), fd.get("file")]).toEqual(["trip-1", "fork-1", "Flight SK101", null]);
    const group = await screen.findByRole("region", { name: "New stop: Lisbon" });
    expect(within(group).getByTestId("proposal-p1")).toBeInTheDocument();
    expect(within(group).getByTestId("proposal-p2")).toBeInTheDocument();
  });

  it("refuses a HEIC file before sending anything", async () => {
    open();
    await userEvent.upload(screen.getByLabelText("Booking file"), new File(["x"], "IMG.HEIC", { type: "image/heic" }), { applyAccept: false });
    expect(await screen.findByRole("alert")).toHaveTextContent(M.heic);
    expect(m.importBooking).not.toHaveBeenCalled();
  });

  it("shows a failure verbatim; not a booking offers another file", async () => {
    m.importBooking.mockResolvedValue({ success: false, code: "not_booking", errors: { _: [M.notBooking("it is a newsletter")] } });
    open();
    await pasteAndRead();
    expect(await screen.findByRole("alert")).toHaveTextContent("This doesn't look like a booking: it is a newsletter.");
    await userEvent.click(screen.getByRole("button", { name: "Try another file" }));
    expect(screen.getByLabelText("Or paste the booking text")).toBeInTheDocument();
  });

  it("busy keeps the file and retries it", async () => {
    m.importBooking.mockResolvedValueOnce({ success: false, code: "busy", errors: { _: [M.busy] } }).mockResolvedValueOnce(RESULT);
    open();
    const pdf = new File(["%PDF-1.4"], "ticket.pdf", { type: "application/pdf" });
    await userEvent.upload(screen.getByLabelText("Booking file"), pdf);
    expect(await screen.findByRole("alert")).toHaveTextContent(M.busy);
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByRole("region", { name: "New stop: Lisbon" });
    expect((m.importBooking.mock.calls[1][0] as FormData).get("file")).toBeInstanceOf(File);
  });

  it("a rejected import says the connection failed and still offers Try again", async () => {
    m.importBooking.mockRejectedValueOnce(new Error("fetch failed"));
    open();
    await userEvent.upload(screen.getByLabelText("Booking file"), new File(["%PDF-1.4"], "ticket.pdf", { type: "application/pdf" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(M.unreachable);
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("confirming a dependent saves its Stop with it, then attaches the original to each booking", async () => {
    open();
    const pdf = new File(["%PDF-1.4"], "ticket.pdf", { type: "application/pdf" });
    await userEvent.upload(screen.getByLabelText("Booking file"), pdf);
    await userEvent.click(within(await screen.findByTestId("proposal-p1")).getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(m.confirmProposal).toHaveBeenCalledTimes(1));
    const [tripId, request, forkId] = m.confirmProposal.mock.calls[0];
    expect([tripId, forkId]).toEqual(["trip-1", "fork-1"]);
    expect(request.proposal.clientId).toBe("p1");
    expect(request.proposedStops.map((s: { clientId: string }) => s.clientId)).toEqual(["s1"]);
    expect(request.resolvedStops).toEqual({});
    await waitFor(() => expect(m.attachImportedBooking).toHaveBeenCalledTimes(1));
    const upload = m.attachImportedBooking.mock.calls[0][0] as FormData;
    expect([upload.get("tripId"), upload.get("targetType"), upload.get("targetId")]).toEqual(["trip-1", "TRANSPORT", "t-new"]);

    m.confirmProposal.mockResolvedValue({ success: true, createdId: "a-new", createdStops: {} });
    await userEvent.click(within(screen.getByTestId("proposal-p2")).getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(m.confirmProposal).toHaveBeenCalledTimes(2));
    expect(m.confirmProposal.mock.calls[1][1]).toMatchObject({ proposedStops: [], resolvedStops: { s1: "stop-new" } });
    await waitFor(() => expect(m.attachImportedBooking).toHaveBeenCalledTimes(2));
    const second = m.attachImportedBooking.mock.calls[1][0] as FormData;
    expect([second.get("targetType"), second.get("targetId")]).toEqual(["ACCOMMODATION", "a-new"]);
  });

  it("an .eml original is kept and sent", async () => {
    open();
    const eml = new File(["From: a@b.c"], "confirmation.eml", { type: "message/rfc822" });
    await userEvent.upload(screen.getByLabelText("Booking file"), eml);
    await userEvent.click(within(await screen.findByTestId("proposal-p1")).getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(m.attachImportedBooking).toHaveBeenCalledTimes(1));
    expect((m.attachImportedBooking.mock.calls[0][0] as FormData).get("file")).toBe(eml);
  });

  it("confirming the New stop first leaves the original file for the booking confirmed next (final review #4)", async () => {
    m.confirmProposal.mockResolvedValueOnce({ success: true, createdId: "stop-new", createdStops: { s1: "stop-new" } });
    open();
    const pdf = new File(["%PDF-1.4"], "ticket.pdf", { type: "application/pdf" });
    await userEvent.upload(screen.getByLabelText("Booking file"), pdf);
    const group = await screen.findByRole("region", { name: "New stop: Lisbon" });
    await userEvent.click(within(group).getAllByRole("button", { name: "Confirm" })[0]);
    await waitFor(() => expect(m.confirmProposal).toHaveBeenCalledTimes(1));
    expect(m.confirmProposal.mock.calls[0][1].proposal.clientId).toBe("s1");
    await within(group).findByText("Added");
    expect(m.attachImportedBooking).not.toHaveBeenCalled();

    m.confirmProposal.mockResolvedValueOnce({ success: true, createdId: "t-new", createdStops: {} });
    await userEvent.click(within(screen.getByTestId("proposal-p1")).getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(m.attachImportedBooking).toHaveBeenCalledTimes(1));
    const upload = m.attachImportedBooking.mock.calls[0][0] as FormData;
    expect([upload.get("targetType"), upload.get("targetId")]).toEqual(["TRANSPORT", "t-new"]);
  });

  it("shows a spinner and how long reading usually takes while the booking is read", async () => {
    let finish: (r: BookingImportResult) => void = () => {};
    m.importBooking.mockReturnValue(new Promise<BookingImportResult>((r) => { finish = r; }));
    open();
    await pasteAndRead();
    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent("Reading your booking…");
    expect(status).toHaveTextContent("This usually takes 5 to 20 seconds.");
    expect(status.querySelector(".animate-spin")).not.toBeNull();
    await act(async () => finish(RESULT));
    await screen.findByRole("region", { name: "New stop: Lisbon" });
  });

  it("a failed booking keeps its saved Stop and shows the error on the card", async () => {
    m.confirmProposal.mockResolvedValue({ success: false, errors: { _: ["Arrival must be after departure"] }, createdStops: { s1: "stop-new" } });
    open();
    await pasteAndRead();
    await userEvent.click(within(await screen.findByTestId("proposal-p1")).getByRole("button", { name: "Confirm" }));
    expect(await within(screen.getByTestId("proposal-p1")).findByRole("alert")).toHaveTextContent("Arrival must be after departure");
    expect(within(screen.getByRole("region", { name: "New stop: Lisbon" })).getByText("Added")).toBeInTheDocument();
    expect(m.attachImportedBooking).not.toHaveBeenCalled(); // pasted text attaches nothing anyway
  });

  it("discarding a proposed Stop discards what depends on it", async () => {
    open();
    await pasteAndRead();
    const group = await screen.findByRole("region", { name: "New stop: Lisbon" });
    await userEvent.click(within(group).getAllByRole("button", { name: "Discard" })[0]);
    expect(screen.queryByTestId("proposal-p1")).toBeNull();
    expect(screen.queryByTestId("proposal-p2")).toBeNull();
  });

  it("concurrent sibling confirms resolve a shared proposed Stop only once (fix round 1)", async () => {
    open();
    await pasteAndRead();
    let resolveFirst!: (value: { success: true; createdId: string; createdStops: Record<string, string> }) => void;
    m.confirmProposal.mockImplementationOnce(
      () => new Promise((resolve) => { resolveFirst = resolve; }),
    );
    m.confirmProposal.mockResolvedValueOnce({ success: true, createdId: "a-new", createdStops: {} });

    const p1Confirm = within(await screen.findByTestId("proposal-p1")).getByRole("button", { name: "Confirm" });
    const p2Confirm = within(screen.getByTestId("proposal-p2")).getByRole("button", { name: "Confirm" });
    await userEvent.click(p1Confirm);
    await userEvent.click(p2Confirm);

    // p2 is still waiting on p1's in-flight creation of the shared Stop: it has not sent anything yet.
    expect(m.confirmProposal).toHaveBeenCalledTimes(1);

    resolveFirst({ success: true, createdId: "t-new", createdStops: { s1: "stop-new" } });
    await waitFor(() => expect(m.confirmProposal).toHaveBeenCalledTimes(2));

    const stopSends = m.confirmProposal.mock.calls.filter(([, request]) =>
      (request as { proposedStops: Array<{ clientId: string }> }).proposedStops.some((s) => s.clientId === "s1"),
    );
    expect(stopSends).toHaveLength(1);
    expect(m.confirmProposal.mock.calls[1][1]).toMatchObject({ proposedStops: [], resolvedStops: { s1: "stop-new" } });
  });

  it("a successful confirm from pasted text never calls attachImportedBooking", async () => {
    open();
    await pasteAndRead();
    await userEvent.click(within(await screen.findByTestId("proposal-p1")).getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(m.confirmProposal).toHaveBeenCalledTimes(1));
    expect(m.attachImportedBooking).not.toHaveBeenCalled();
  });

  it("a failed upload shows the attachFailed notice and the record stays confirmed", async () => {
    m.attachImportedBooking.mockResolvedValue({ success: false, errors: { _: ["no space"] } });
    open();
    const pdf = new File(["%PDF-1.4"], "ticket.pdf", { type: "application/pdf" });
    await userEvent.upload(screen.getByLabelText("Booking file"), pdf);
    await userEvent.click(within(await screen.findByTestId("proposal-p1")).getByRole("button", { name: "Confirm" }));
    expect(await screen.findByText(M.attachFailed)).toBeInTheDocument();
    expect(within(screen.getByTestId("proposal-p1")).getByText("Added")).toBeInTheDocument();
  });

  it("tapping Confirm twice before its Stop resolves only sends the booking once (fix round 2)", async () => {
    open();
    await pasteAndRead();
    let resolveFirst!: (value: { success: true; createdId: string; createdStops: Record<string, string> }) => void;
    m.confirmProposal.mockImplementationOnce(
      () => new Promise((resolve) => { resolveFirst = resolve; }),
    );
    m.confirmProposal.mockResolvedValue({ success: true, createdId: "a-new", createdStops: {} });

    const p1Confirm = within(await screen.findByTestId("proposal-p1")).getByRole("button", { name: "Confirm" });
    const p2Confirm = within(screen.getByTestId("proposal-p2")).getByRole("button", { name: "Confirm" });

    // p1 owns creating the shared Stop and is left pending; p2 starts waiting
    // on it, then gets tapped again before React can disable its button -
    // both taps land before any state commits, in a single act().
    fireEvent.click(p1Confirm);
    // Let p1's confirm() run up to its (mocked, still-pending) network call,
    // so resolveFirst is captured before this test uses it below.
    await act(async () => {
      await Promise.resolve();
    });
    act(() => {
      fireEvent.click(p2Confirm);
      fireEvent.click(p2Confirm);
    });

    resolveFirst({ success: true, createdId: "t-new", createdStops: { s1: "stop-new" } });
    await waitFor(() => expect(m.confirmProposal.mock.calls.length).toBeGreaterThanOrEqual(2));

    const p2Calls = m.confirmProposal.mock.calls.filter(
      ([, request]) => (request as { proposal: { clientId: string } }).proposal.clientId === "p2",
    );
    expect(p2Calls).toHaveLength(1);
  });

  it("when the owner fails before creating the Stop, the waiting sibling creates it itself", async () => {
    open();
    await pasteAndRead();
    let resolveFirst!: (value: { success: false; errors: { _: string[] }; createdStops: Record<string, string> }) => void;
    m.confirmProposal.mockImplementationOnce(
      () => new Promise((resolve) => { resolveFirst = resolve; }),
    );
    m.confirmProposal.mockResolvedValueOnce({ success: true, createdId: "a-new", createdStops: { s1: "stop-new" } });

    const p1Confirm = within(await screen.findByTestId("proposal-p1")).getByRole("button", { name: "Confirm" });
    const p2Confirm = within(screen.getByTestId("proposal-p2")).getByRole("button", { name: "Confirm" });
    await userEvent.click(p1Confirm);
    await userEvent.click(p2Confirm);

    expect(m.confirmProposal).toHaveBeenCalledTimes(1);
    // p1 fails without ever saving the Stop.
    resolveFirst({ success: false, errors: { _: ["Arrival must be after departure"] }, createdStops: {} });
    await waitFor(() => expect(m.confirmProposal).toHaveBeenCalledTimes(2));

    const p2Call = m.confirmProposal.mock.calls[1][1] as { proposedStops: Array<{ clientId: string }>; resolvedStops: Record<string, string> };
    expect(p2Call.proposedStops.map((s) => s.clientId)).toEqual(["s1"]);
    expect(p2Call.resolvedStops).toEqual({});
    await waitFor(() => expect(within(screen.getByTestId("proposal-p2")).getByText("Added")).toBeInTheDocument());
  });

  it("Edit opens the form in Proposal mode; Confirm there saves the edited version", async () => {
    open();
    await pasteAndRead();
    await userEvent.click(within(await screen.findByTestId("proposal-p2")).getByRole("button", { name: "Edit" }));
    const name = await screen.findByDisplayValue("Casa do Rio Lisboa");
    await userEvent.clear(name);
    await userEvent.type(name, "Casa Nova");
    expect(within(screen.getByTestId("proposal-p2")).getByText("Casa Nova")).toBeInTheDocument(); // live preview in the sheet
    await userEvent.click(screen.getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(m.confirmProposal).toHaveBeenCalled());
    expect(m.confirmProposal.mock.calls[0][1].proposal.input).toMatchObject({ name: "Casa Nova", stopId: "proposed:s1" });
    expect(m.confirmProposal.mock.calls[0][1].proposedStops.map((s: { clientId: string }) => s.clientId)).toEqual(["s1"]);
    await waitFor(() => expect(screen.queryByDisplayValue("Casa Nova")).toBeNull());
    expect(within(screen.getByTestId("proposal-p2")).getByText("Added")).toBeInTheDocument();
    expect(within(screen.getByTestId("proposal-p2")).getByText("Casa Nova")).toBeInTheDocument();
  });

  it("cancelling an Edit puts the Proposal back as it was", async () => {
    open();
    await pasteAndRead();
    await userEvent.click(within(await screen.findByTestId("proposal-p2")).getByRole("button", { name: "Edit" }));
    const name = await screen.findByDisplayValue("Casa do Rio Lisboa");
    await userEvent.type(name, " X");
    expect(within(screen.getByTestId("proposal-p2")).getByText("Casa do Rio Lisboa X")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(within(screen.getByTestId("proposal-p2")).getByText("Casa do Rio Lisboa")).toBeInTheDocument());
    expect(m.confirmProposal).not.toHaveBeenCalled();
  });

  it("editing a proposed Stop renames its group", async () => {
    m.confirmProposal.mockResolvedValue({ success: true, createdId: "stop-new", createdStops: { s1: "stop-new" } });
    open();
    await pasteAndRead();
    const group = await screen.findByRole("region", { name: "New stop: Lisbon" });
    await userEvent.click(within(group).getAllByRole("button", { name: "Edit" })[0]);
    const name = await screen.findByDisplayValue("Lisbon");
    await userEvent.clear(name);
    await userEvent.type(name, "Lisboa");
    await userEvent.click(screen.getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(m.confirmProposal).toHaveBeenCalled());
    expect(m.confirmProposal.mock.calls[0][1].proposal).toMatchObject({ clientId: "s1", kind: "stop", input: { name: "Lisboa" } });
    expect(await screen.findByRole("region", { name: "New stop: Lisboa" })).toBeInTheDocument();
  });

  it("cancelling after a failed edited confirm drops the error about the edited version (fix round 1)", async () => {
    m.confirmProposal.mockResolvedValue({ success: false, errors: { _: ["Check-out must be after check-in"] }, createdStops: {} });
    open();
    await pasteAndRead();
    await userEvent.click(within(await screen.findByTestId("proposal-p2")).getByRole("button", { name: "Edit" }));
    await userEvent.type(await screen.findByDisplayValue("Casa do Rio Lisboa"), " X");
    await userEvent.click(screen.getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(within(screen.getByTestId("proposal-p2")).getByText("Check-out must be after check-in")).toBeInTheDocument());
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(within(screen.getByTestId("proposal-p2")).getByText("Casa do Rio Lisboa")).toBeInTheDocument());
    expect(within(screen.getByTestId("proposal-p2")).queryByRole("alert")).toBeNull();
  });
});

describe("BookingImportSheet records the start", () => {
  it("records booking-import-started once when Read booking sends the text", async () => {
    open();
    expect(recordUsageAction).not.toHaveBeenCalled();
    await pasteAndRead();
    expect(recordUsageAction).toHaveBeenCalledTimes(1);
    expect(recordUsageAction).toHaveBeenCalledWith("booking-import-started");
    expect(m.importBooking).toHaveBeenCalledTimes(1);
  });

  it("a file refused before it is sent is not counted", async () => {
    open();
    await userEvent.upload(screen.getByLabelText("Booking file"), new File(["x"], "IMG.HEIC", { type: "image/heic" }), { applyAccept: false });
    await screen.findByRole("alert");
    expect(recordUsageAction).not.toHaveBeenCalled();
  });
});

describe("BookingImportSheet: closing with changes", () => {
  function openWith(onOpenChange = vi.fn()) {
    render(<BookingImportSheet tripId="trip-1" forkId="fork-1" open onOpenChange={onOpenChange} />);
    return onOpenChange;
  }

  it("closes on Escape with no prompt when nothing was pasted", async () => {
    const onOpenChange = openWith();
    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.queryByText("Discard changes?")).toBeNull();
  });

  it("asks on Escape once text has been pasted", async () => {
    const onOpenChange = openWith();
    await userEvent.type(screen.getByLabelText("Or paste the booking text"), "x");
    await userEvent.keyboard("{Escape}");
    expect(screen.getByText("Discard changes?")).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("asks on Escape while parsed Proposals are waiting to be confirmed", async () => {
    const onOpenChange = openWith();
    await pasteAndRead();
    await screen.findByRole("region", { name: "New stop: Lisbon" });
    await userEvent.keyboard("{Escape}");
    expect(screen.getByText("Discard changes?")).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  async function readAFileThatNeverFinishes() {
    m.importBooking.mockReturnValue(new Promise<BookingImportResult>(() => {}));
    await userEvent.upload(screen.getByLabelText("Booking file"), new File(["%PDF-1.4"], "ticket.pdf", { type: "application/pdf" }));
    await screen.findByText("Reading your booking…");
  }

  it("asks on Escape while an uploaded file is being read", async () => {
    const onOpenChange = openWith();
    await readAFileThatNeverFinishes();
    await userEvent.keyboard("{Escape}");
    expect(screen.getByText("Discard changes?")).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("asks on the dialog's own X while an uploaded file is being read", async () => {
    const onOpenChange = openWith();
    await readAFileThatNeverFinishes();
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.getByText("Discard changes?")).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("Cancel closes without asking even with pasted text", async () => {
    const onOpenChange = openWith();
    await userEvent.type(screen.getByLabelText("Or paste the booking text"), "x");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.queryByText("Discard changes?")).toBeNull();
  });
});
