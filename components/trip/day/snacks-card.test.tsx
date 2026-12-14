import { render, screen, within } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { viewVerdicts, type SnackView } from "@/lib/snacks";

vi.mock("@/server/actions/snacks", () => ({
  createSnack: vi.fn(),
  updateSnack: vi.fn(),
  deleteSnack: vi.fn(),
  saveVerdict: vi.fn(),
  deleteVerdict: vi.fn(),
}));
vi.mock("@/server/actions/attachments", () => ({ uploadAttachment: vi.fn(), deleteAttachment: vi.fn() }));
vi.mock("@/components/snacks/pending-snack-card", () => ({
  PendingSnackCard: ({ item }: { item: Extract<OutboxItem, { kind: "snack" }> }) => <h3 data-waiting>{item.snack.name}</h3>,
}));

import type { OutboxItem } from "@/lib/outbox/types";
import { OutboxContext, type Outbox } from "@/components/outbox/outbox-context";
import { SnacksCard } from "./snacks-card";

const ME = { id: "u1", name: "Cam", image: null };

const snack = (id: string, name: string): SnackView => ({
  id, date: "2026-12-05", name, where: "", stop: null, stopOptions: [], photo: null, addedBy: ME,
  createdAt: "2026-12-05T10:00:00.000Z", ...viewVerdicts([], ME.id),
});

const waiting = (id: string, name: string, date = "2026-12-05", status: OutboxItem["status"] = "waiting"): OutboxItem => ({
  kind: "snack", id, userId: "u1", tripId: "t1", createdAt: 1, status, error: null, attempts: 0, nextAttemptAt: 0,
  snack: { date, name, where: "", stopId: null }, photo: null, verdict: null,
});

let outbox: Outbox;

function withOutbox(ui: React.ReactNode, items: OutboxItem[] = []) {
  outbox = { userId: "u1", items, enqueue: vi.fn(), update: vi.fn(), discard: vi.fn(), retry: vi.fn(), sendNow: vi.fn(), pruneSeen: vi.fn() };
  return <OutboxContext.Provider value={outbox}>{ui}</OutboxContext.Provider>;
}

const renderCard = (items: SnackView[], outboxItems: OutboxItem[] = []) =>
  render(withOutbox(<SnacksCard tripId="t1" date="2026-12-05" snacks={{ open: true, items, stopOptions: [] }} />, outboxItems));

describe("SnacksCard", () => {
  it("gives each day's card its own heading id, so a carousel of days never repeats one", () => {
    const { container } = render(
      withOutbox(
        <>
          <SnacksCard tripId="t1" date="2026-12-05" snacks={{ open: true, items: [snack("a", "Pretzel")], stopOptions: [] }} />
          <SnacksCard tripId="t1" date="2026-12-06" snacks={{ open: true, items: [snack("b", "Strudel")], stopOptions: [] }} />
        </>,
      ),
    );
    const ids = [...container.querySelectorAll("section[data-snacks]")].map((s) => s.getAttribute("aria-labelledby")!);
    expect(new Set(ids).size).toBe(2);
    for (const id of ids) expect(container.querySelector(`h2[id="${id}"]`)?.textContent).toBe("Snacks");
  });

  it("renders nothing on a day with no Snacks", () => {
    const { container } = renderCard([]);
    expect(container).toBeEmptyDOMElement();
  });

  it("lists the day's Snacks in the order they were added", () => {
    renderCard([snack("a", "Bretzel"), snack("b", "Tarte flambee"), snack("c", "Glühwein")]);
    const card = screen.getByRole("region", { name: "Snacks" });
    expect(within(card).getByRole("heading", { level: 2, name: "Snacks" })).toBeInTheDocument();
    expect(within(card).getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Bretzel", "Tarte flambee", "Glühwein"]);
  });

  it("lists waiting Snacks first", () => {
    renderCard([snack("a", "Bretzel")], [waiting("cw1", "Strudel"), waiting("cw2", "Tomorrow's", "2026-12-06"), waiting("a", "Bretzel", "2026-12-05", "sent")]);
    const card = screen.getByRole("region", { name: "Snacks" });
    expect(within(card).getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Strudel", "Bretzel"]);
  });

  it("shows a day with only waiting Snacks", () => {
    renderCard([], [waiting("cw1", "Strudel")]);
    expect(within(screen.getByRole("region", { name: "Snacks" })).getByText("Strudel")).toBeInTheDocument();
  });

  it("calls pruneSeen with the server ids", () => {
    renderCard([snack("a", "Bretzel"), snack("b", "Tarte flambee")], [waiting("a", "Bretzel", "2026-12-05", "sent")]);
    expect(outbox.pruneSeen).toHaveBeenLastCalledWith(["a", "b"]);
  });
});
