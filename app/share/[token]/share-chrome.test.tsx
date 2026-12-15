import type { Route } from "next";
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { ShareTopBar } from "./share-top-bar";
import { ShareCta, ShareFooter, SHARE_FOOTER_COPY, SHARE_VISITS_FOOTER_COPY } from "./share-cta";

const hrefs = { requestAccess: "/?panel=request&ref=share&t=abc" as Route, useRoute: "/?panel=sign-in&callbackUrl=x" as Route, fromScratch: "/?panel=sign-in&callbackUrl=y" as Route };

describe("ShareTopBar (SHARE.md §2)", () => {
  it("shows the logo and says it's a shared trip, with no sign-up link", () => {
    render(<ShareTopBar />);
    expect(screen.getByText("You’re viewing a shared trip")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });
});

describe("ShareCta: the promo is one line (spec 2026-12-04 R5)", () => {
  const PROMO = "Planned with Teepee. Plan your own trip";

  it.each(["before", "during", "after"] as const)("%s: one line with one link, the same words at every stage", (stage) => {
    const { container } = render(<ShareCta stage={stage} stopCount={6} hrefs={hrefs} />);
    const promo = container.querySelector("[data-slot='share-cta']")!;
    expect(promo.tagName).toBe("P");
    expect(promo.textContent).toBe(PROMO);
    expect(promo.querySelectorAll("a")).toHaveLength(1);
    expect(screen.queryByRole("heading")).toBeNull();
  });

  it.each(["before", "during"] as const)("%s: the link goes to the waiting list", (stage) => {
    render(<ShareCta stage={stage} stopCount={6} hrefs={hrefs} />);
    expect(screen.getByRole("link", { name: "Plan your own trip" })).toHaveAttribute("href", hrefs.requestAccess);
  });

  it("after: the link starts a trip from this route", () => {
    render(<ShareCta stage="after" stopCount={6} hrefs={hrefs} />);
    expect(screen.getByRole("link", { name: "Plan your own trip" })).toHaveAttribute("href", hrefs.useRoute);
  });

  it("after with no Stops to copy: the link goes to the waiting list", () => {
    render(<ShareCta stage="after" stopCount={0} hrefs={hrefs} />);
    expect(screen.getByRole("link", { name: "Plan your own trip" })).toHaveAttribute("href", hrefs.requestAccess);
  });

  it("is no longer the tall sun card", () => {
    const { container } = render(<ShareCta stage="before" stopCount={1} hrefs={hrefs} />);
    const promo = container.querySelector("[data-slot='share-cta']")!;
    expect(promo.className).not.toMatch(/\bshadow-hard-5\b|\bbg-sun\b(?!\/)/);
    expect(container.querySelector("[data-cta-button]")).toBeNull();
    expect(container.innerHTML).not.toMatch(/shadow-soft|bg-card\/40|border-border\/70/);
  });
});

describe("ShareFooter", () => {
  it("is the one closing line; the old Made-with line is gone", () => {
    render(<ShareFooter />);
    expect(screen.getByText(SHARE_FOOTER_COPY)).toBeInTheDocument();
    expect(screen.queryByText(/Made with Teepee/)).not.toBeInTheDocument();
  });

  it("says the page counts visits and links to the privacy page", () => {
    render(<ShareFooter />);
    expect(screen.getByText(SHARE_VISITS_FOOTER_COPY, { exact: false })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
  });
});
