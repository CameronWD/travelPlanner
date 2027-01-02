import { render, screen } from "@testing-library/react";
import { it, expect, describe } from "vitest";
import { within } from "@testing-library/react";
import { AttachmentLinks } from "@/components/trip/attachment-links";

const att = { id: "a1", filename: "boarding.pdf", mime: "application/pdf", size: 1, url: "/api/attachments/a1", uploadedById: "u1", createdAt: new Date() };

it("links each attachment and renders nothing when empty", () => {
  const { container, rerender } = render(<AttachmentLinks attachments={[att]} />);
  const link = screen.getByRole("link", { name: /boarding.pdf/i });
  expect(link).toHaveAttribute("href", "/api/attachments/a1");
  rerender(<AttachmentLinks attachments={[]} />);
  expect(container).toBeEmptyDOMElement();
});

it("opens attachments in-app so the offline cache can serve them", () => {
  render(<AttachmentLinks attachments={[att]} />);
  const link = screen.getByRole("link", { name: /boarding\.pdf/i });
  expect(link).not.toHaveAttribute("target");
});

it("shows a titled file by its title", () => {
  render(<AttachmentLinks attachments={[{ ...att, title: "Boarding pass" }]} />);
  expect(screen.getByRole("link", { name: /Boarding pass/ })).toBeInTheDocument();
});

it("stacks attachments one per line with no gap between them", () => {
  render(<AttachmentLinks attachments={[att, { ...att, id: "a2", filename: "tickets.pdf", url: "/api/attachments/a2" }]} />);
  const wrapper = screen.getByRole("link", { name: /boarding\.pdf/i }).closest("ul")!;
  expect(wrapper.className).toMatch(/flex-col/);
  expect(wrapper.className).not.toMatch(/gap-/);
});

it("gives each link a 32-point touch height across the full line", () => {
  render(<AttachmentLinks attachments={[att, { ...att, id: "a2", filename: "tickets.pdf", url: "/api/attachments/a2" }]} />);
  for (const name of [/boarding\.pdf/i, /tickets\.pdf/i]) {
    const link = screen.getByRole("link", { name });
    expect(link.className).toMatch(/pointer-coarse:min-h-8/);
    expect(link.className).toMatch(/w-full/);
    expect(link.className).not.toMatch(/pointer-coarse:min-h-11/);
    expect(link.className).not.toMatch(/pointer-coarse:min-w-11/);
  }
});

it("labels a booking partner's file with the Transport it is filed on, and opens the same file", () => {
  render(<AttachmentLinks attachments={[att, { ...att, id: "a2", filename: "eticket.pdf", url: "/api/attachments/a2", filedOn: "Denpasar → Bangkok" }]} />);
  const partner = screen.getByRole("link", { name: "eticket.pdf on Denpasar → Bangkok" });
  expect(partner).toHaveAttribute("href", "/api/attachments/a2");
  expect(within(partner).getByText("Denpasar → Bangkok").className).toMatch(/text-muted-foreground/);
  expect(screen.getByRole("link", { name: "boarding.pdf" })).toBeInTheDocument();
});

describe("a Connection leg's files", () => {
  const partner = { ...att, id: "pass", filename: "pass.pdf", url: "/api/attachments/pass", filedOn: "BKK → MUC" };

  it("lists its own files first, then the rest of the booking under a heading with each file's leg", () => {
    render(<AttachmentLinks attachments={[partner, att]} />);
    const heading = screen.getByText("Rest of this booking");
    const own = screen.getByRole("link", { name: "boarding.pdf" });
    const other = screen.getByRole("link", { name: "pass.pdf on BKK → MUC" });
    expect(own.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(heading.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(other).getByText("BKK → MUC")).toBeVisible();
  });

  it("shows only the heading group when the leg has no files of its own", () => {
    render(<AttachmentLinks attachments={[partner]} />);
    expect(screen.getByText("Rest of this booking")).toBeInTheDocument();
    expect(screen.queryAllByRole("list")).toHaveLength(1);
  });

  it("has no heading when every file is its own", () => {
    render(<AttachmentLinks attachments={[att]} />);
    expect(screen.queryByText("Rest of this booking")).toBeNull();
  });
});

it("lets a long unbroken file name wrap inside its own element", () => {
  const name = "Eurostar_eTicket_9014_LONDON-PARIS_2026-12-18_CONFIRMED.pdf";
  render(<AttachmentLinks attachments={[{ ...att, filename: name }]} />);
  const link = screen.getByRole("link", { name });
  const label = within(link).getByText(name);
  expect(label).not.toBe(link);
  expect(label.className).toContain("min-w-0");
  expect(label.className).toContain("[overflow-wrap:anywhere]");
});

it("puts a booking partner's leg on its own line under the name, free to wrap", () => {
  const name = "Eurostar_eTicket_9014_LONDON-PARIS_2026-12-18_CONFIRMED.pdf";
  const leg = "ROME FIUMICINO Terminal: 3 → DOHA HAMAD INTERNATIONAL";
  render(<AttachmentLinks attachments={[att, { ...att, id: "a2", filename: name, filedOn: leg }]} />);
  const link = screen.getByRole("link", { name: `${name} on ${leg}` });
  const label = within(link).getByText(name);
  const legLabel = within(link).getByText(leg);
  expect(link.className).toMatch(/flex-col/);
  expect(label.parentElement).not.toBe(link);
  expect(label.parentElement).not.toContainElement(legLabel);
  expect(legLabel.className).toContain("break-words");
  expect(legLabel.className).not.toContain("shrink-0");
  expect(legLabel.className).not.toContain("whitespace-nowrap");
});

it("keeps a leg's own file to a single row", () => {
  render(<AttachmentLinks attachments={[att]} />);
  expect(screen.getByRole("link", { name: "boarding.pdf" }).children).toHaveLength(1);
});
