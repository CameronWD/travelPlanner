import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";

const { useWaitingMock } = vi.hoisted(() => ({ useWaitingMock: vi.fn() }));
vi.mock("./waiting-context", () => ({ useWaiting: useWaitingMock }));
vi.mock("next/link", () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

import { WaitingCount, JournalCatchUpLink } from "./waiting-count";

beforeEach(() => {
  useWaitingMock.mockReturnValue({ snacks: 0, journalDays: 0 });
});

describe("WaitingCount", () => {
  it("says how many Journal days to catch up", () => {
    useWaitingMock.mockReturnValue({ snacks: 0, journalDays: 3 });
    render(<WaitingCount kind="journal" />);
    expect(screen.getByText("3 to catch up")).toBeInTheDocument();
  });

  it("renders nothing for Journal when none wait", () => {
    const { container } = render(<WaitingCount kind="journal" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("says how many Snacks are waiting on you", () => {
    useWaitingMock.mockReturnValue({ snacks: 2, journalDays: 0 });
    render(<WaitingCount kind="snacks" />);
    expect(screen.getByText("2 waiting on you")).toBeInTheDocument();
  });

  it("renders nothing for Snacks when none wait", () => {
    const { container } = render(<WaitingCount kind="snacks" />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("JournalCatchUpLink", () => {
  it("links to the Journal with the days to catch up", () => {
    useWaitingMock.mockReturnValue({ snacks: 0, journalDays: 3 });
    render(<JournalCatchUpLink slug="vienna" />);
    expect(screen.getByRole("link", { name: "3 days to catch up" }).getAttribute("href")).toContain("/journal");
  });

  it("uses the singular for one day", () => {
    useWaitingMock.mockReturnValue({ snacks: 0, journalDays: 1 });
    render(<JournalCatchUpLink slug="vienna" />);
    expect(screen.getByRole("link", { name: "1 day to catch up" })).toBeInTheDocument();
  });

  it("renders nothing when no days wait", () => {
    const { container } = render(<JournalCatchUpLink slug="vienna" />);
    expect(container).toBeEmptyDOMElement();
  });
});
