import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

vi.mock("next/link", async () => (await import("@/test/app-link-mock")).nextLinkMock);

import WrappedError from "./error";

const report = vi.fn();

beforeEach(() => {
  report.mockReset().mockResolvedValue(new Response());
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", report);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("reports the failure, reads the page again on Try again, and offers a way out", () => {
  const retry = vi.fn();
  const { container } = render(<WrappedError error={Object.assign(new Error("boom"), { digest: "d1" })} retry={retry} />);
  expect(container).not.toHaveTextContent("boom");
  expect(report).toHaveBeenCalledWith("/api/client-error", expect.objectContaining({ body: expect.stringContaining('"digest":"d1"') }));
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(retry).toHaveBeenCalledOnce();
  expect(screen.getByRole("link", { name: "Back to trips" })).toHaveAttribute("href", "/trips");
});
