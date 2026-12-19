import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";

const mockUsePathname = vi.fn(() => "/trips/t1");
vi.mock("next/navigation", () => ({ usePathname: () => mockUsePathname() }));
vi.mock("next/link", () => ({
  useLinkStatus: () => ({ pending: false }),
  default: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; children?: React.ReactNode }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));

import TripsError from "./error";

beforeEach(() => {
  mockUsePathname.mockReturnValue("/trips/t1");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response())));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the trips error screen", () => {
  // It also catches a failure in the trip layout itself (the layout above a
  // segment's own error.tsx is outside that boundary). It no longer owns a
  // rail: AppShellRail in the app layout stays on screen above it.
  it.each(["/trips/t1", "/trips"])("renders its content and no rail of its own (%s)", (path) => {
    mockUsePathname.mockReturnValue(path);
    const { container } = render(<TripsError error={new Error("boom")} reset={() => {}} />);
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(container.querySelector('nav[aria-label="Teepee"]')).toBeNull();
    expect(screen.queryByRole("navigation")).toBeNull();
  });
});
