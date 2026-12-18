import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { OutboxContext, type Outbox } from "@/components/outbox/outbox-context";
import type { OutboxItem } from "@/lib/outbox/types";
import { WaitingProvider, useWaiting } from "./waiting-context";

const answer = { snackIds: ["a", "b"], journalDates: ["2026-12-12"] };
const fetchMock = vi.fn();

function outbox(items: OutboxItem[] = []): Outbox {
  return { userId: "u1", items } as Outbox;
}

function Reader() {
  const { snacks, journalDays } = useWaiting();
  return <p data-testid="out">{`${snacks}/${journalDays}`}</p>;
}

function tree(stamp: number, items: OutboxItem[] = []) {
  return (
    <OutboxContext.Provider value={outbox(items)}>
      <WaitingProvider tripId="t1" stamp={stamp}>
        <Reader />
      </WaitingProvider>
    </OutboxContext.Provider>
  );
}

const verdictItem = {
  id: "v", userId: "u1", tripId: "t1", createdAt: 1, status: "waiting", error: null, attempts: 0, nextAttemptAt: 0,
  kind: "verdict", snackId: "a", score: 4, comment: "",
} as OutboxItem;

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("WaitingProvider", () => {
  it("reads the counts from the route", async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => answer });
    render(tree(1));
    expect(screen.getByTestId("out")).toHaveTextContent("0/0");
    await waitFor(() => expect(screen.getByTestId("out")).toHaveTextContent("2/1"));
    expect(fetchMock.mock.calls[0][0]).toBe("/api/trips/t1/waiting");
  });

  it("stays at zero when the fetch rejects", async () => {
    fetchMock.mockRejectedValue(new Error("offline"));
    render(tree(1));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(screen.getByTestId("out")).toHaveTextContent("0/0");
  });

  it("stays at zero on a non-OK response", async () => {
    fetchMock.mockResolvedValue({ ok: false, json: async () => answer });
    render(tree(1));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(screen.getByTestId("out")).toHaveTextContent("0/0");
  });

  it("fetches again for a new stamp, and not for the same one", async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => answer });
    const { rerender } = render(tree(1));
    await waitFor(() => expect(screen.getByTestId("out")).toHaveTextContent("2/1"));
    rerender(tree(1));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    rerender(tree(2));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });

  it("takes off what the Outbox already holds without another fetch", async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => answer });
    const { rerender } = render(tree(1));
    await waitFor(() => expect(screen.getByTestId("out")).toHaveTextContent("2/1"));
    rerender(tree(1, [verdictItem]));
    expect(screen.getByTestId("out")).toHaveTextContent("1/1");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("keeps a sent item counted as done while the next fetch is pending", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ snackIds: ["a", "b"], journalDates: [] }) });
    const { rerender } = render(tree(1, [{ ...verdictItem, status: "sent" } as OutboxItem]));
    await waitFor(() => expect(screen.getByTestId("out")).toHaveTextContent("1/0"));
    fetchMock.mockReturnValue(new Promise(() => {}));
    rerender(tree(2, []));
    expect(screen.getByTestId("out")).toHaveTextContent("1/0");
  });

  it("brings the count back when a waiting item is discarded", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ snackIds: ["a", "b"], journalDates: [] }) });
    const { rerender } = render(tree(1, [verdictItem]));
    await waitFor(() => expect(screen.getByTestId("out")).toHaveTextContent("1/0"));
    fetchMock.mockReturnValue(new Promise(() => {}));
    rerender(tree(2, []));
    expect(screen.getByTestId("out")).toHaveTextContent("2/0");
  });
});

describe("useWaiting", () => {
  it("is zero outside a provider", () => {
    render(<Reader />);
    expect(screen.getByTestId("out")).toHaveTextContent("0/0");
  });
});
