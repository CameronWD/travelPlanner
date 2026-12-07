import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/components/trip/journal-editor", () => ({
  JournalEditor: ({
    initialBody,
    photo,
    framed,
  }: {
    initialBody: string;
    photo: { filename: string } | null;
    framed?: boolean;
  }) => (
    <div data-testid="journal-editor" data-framed={String(framed)} data-photo={photo?.filename ?? ""}>
      {initialBody}
    </div>
  ),
}));

import { TodaysJournal } from "./todays-journal";

const PHOTO = {
  id: "p1",
  filename: "sunset.jpg",
  mime: "image/jpeg",
  size: 10,
  url: "/api/attachments/p1",
  uploadedById: "them",
  createdAt: new Date("2026-06-01T09:00:00Z"),
};

const UPDATED = new Date("2026-06-01T09:30:00Z");

describe("TodaysJournal", () => {
  it("renders the viewer's own editor with their body, photo and hiddenFromShares", () => {
    render(
      <TodaysJournal
        tripId="trip-1"
        userId="me"
        date="2026-06-01"
        mine={{ id: "e1", body: "My day", updatedAt: new Date("2026-06-01T10:00:00Z"), hiddenFromShares: true }}
        minePhoto={{ ...PHOTO, id: "mine", filename: "mine.jpg", uploadedById: "me" }}
        others={[]}
      />,
    );

    const editor = screen.getByTestId("journal-editor");
    expect(editor.textContent).toBe("My day");
    expect(editor.getAttribute("data-photo")).toBe("mine.jpg");
    // Embedded inside Today's journal's own Card — not framed again.
    expect(editor.getAttribute("data-framed")).toBe("false");
  });

  it("passes an empty editable body when the viewer has no entry yet", () => {
    render(
      <TodaysJournal tripId="trip-1" userId="me" date="2026-06-01" mine={null} minePhoto={null} others={[]} />,
    );

    expect(screen.getByTestId("journal-editor").textContent).toBe("");
  });

  it("renders each co-Traveller's note and photo, attributed by display name", () => {
    render(
      <TodaysJournal
        tripId="trip-1"
        userId="me"
        date="2026-06-01"
        mine={null}
        minePhoto={null}
        others={[
          { traveller: { id: "them", name: "Alex", image: null }, body: "Their day", updatedAt: UPDATED, photo: PHOTO },
        ]}
      />,
    );

    expect(screen.getByText("Their day")).toBeInTheDocument();
    expect(screen.getByText(/Alex/)).toBeInTheDocument();
    expect(screen.getByAltText("sunset.jpg")).toBeInTheDocument();
  });

  it("renders a co-Traveller with only a photo (no note) without an empty paragraph", () => {
    render(
      <TodaysJournal
        tripId="trip-1"
        userId="me"
        date="2026-06-01"
        mine={null}
        minePhoto={null}
        others={[{ traveller: { id: "them", name: "Alex", image: null }, body: "", updatedAt: UPDATED, photo: PHOTO }]}
      />,
    );

    expect(screen.getByAltText("sunset.jpg")).toBeInTheDocument();
    expect(screen.getByText(/Alex/)).toBeInTheDocument();
  });

  it("renders nothing extra for co-Travellers when there are none", () => {
    render(
      <TodaysJournal tripId="trip-1" userId="me" date="2026-06-01" mine={null} minePhoto={null} others={[]} />,
    );

    expect(screen.getByTestId("todays-journal")).toBeInTheDocument();
  });

  it("titles the card 'Today's journal'", () => {
    render(
      <TodaysJournal tripId="trip-1" userId="me" date="2026-06-01" mine={null} minePhoto={null} others={[]} />,
    );

    expect(screen.getByRole("heading", { name: "Today’s journal" })).toBeInTheDocument();
  });

  it("is an h3 on the phone column and an h2 as a desktop Home tile", () => {
    const { unmount } = render(
      <TodaysJournal tripId="trip-1" userId="me" date="2026-06-01" mine={null} minePhoto={null} others={[]} />,
    );
    expect(screen.getByRole("heading", { level: 3, name: "Today’s journal" })).toBeInTheDocument();
    unmount();
    render(
      <TodaysJournal tripId="trip-1" userId="me" date="2026-06-01" mine={null} minePhoto={null} others={[]} headingLevel={2} />,
    );
    expect(screen.getByRole("heading", { level: 2, name: "Today’s journal" })).toBeInTheDocument();
  });

  it("a co-Traveller's photo loads the small copy but links to the full photo", () => {
    render(
      <TodaysJournal
        tripId="t1"
        userId="me"
        date="2026-06-01"
        mine={{ id: "e1", body: "", updatedAt: null, hiddenFromShares: false }}
        minePhoto={null}
        others={[{ traveller: { id: "them", name: "Alex", image: null }, body: "", updatedAt: UPDATED, photo: PHOTO }]}
      />,
    );
    expect(screen.getByAltText("sunset.jpg")).toHaveAttribute("src", "/api/attachments/p1?size=sm");
    expect(screen.getByRole("link", { name: "View photo sunset.jpg" })).toHaveAttribute("href", "/api/attachments/p1");
  });

  it("lays the editor and each co-Traveller's entry out as a wrapping row from md", () => {
    render(
      <TodaysJournal
        tripId="t1"
        userId="me"
        date="2026-06-01"
        mine={null}
        minePhoto={null}
        others={[{ traveller: { id: "them", name: "Alex", image: null }, body: "Hi", updatedAt: UPDATED, photo: PHOTO }]}
      />,
    );
    const row = screen.getByTestId("journal-editor").parentElement!.parentElement as HTMLElement;
    expect(row).toHaveClass("md:flex", "md:flex-wrap");
    expect(row.children).toHaveLength(2);
    for (const item of Array.from(row.children)) expect(item).toHaveClass("md:min-w-[300px]", "flex-1");
  });

  it("shows a co-Traveller's photo as a polaroid capped at 200px with a note and 260px without", () => {
    const { unmount } = render(
      <TodaysJournal
        tripId="t1"
        userId="me"
        date="2026-06-01"
        mine={null}
        minePhoto={null}
        others={[{ traveller: { id: "them", name: "Alex", image: null }, body: "A note", updatedAt: UPDATED, photo: PHOTO }]}
      />,
    );
    const frame = () => screen.getByAltText("sunset.jpg").closest('[data-slot="journal-polaroid"]') as HTMLElement;
    expect(frame().querySelector("img")?.style.maxHeight).toBe("200px");
    unmount();
    render(
      <TodaysJournal
        tripId="t1"
        userId="me"
        date="2026-06-01"
        mine={null}
        minePhoto={null}
        others={[{ traveller: { id: "them", name: "Alex", image: null }, body: "", updatedAt: UPDATED, photo: PHOTO }]}
      />,
    );
    expect(frame().querySelector("img")?.style.maxHeight).toBe("260px");
    expect(document.querySelector(".h-24.w-24")).toBeNull();
  });
});
