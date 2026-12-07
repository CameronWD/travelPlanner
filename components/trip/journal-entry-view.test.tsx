import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { JournalEntryView } from "./journal-entry-view";

const UPDATED = new Date("2026-01-05T20:00:00Z");

describe("JournalEntryView — Playground kit shape (Task 13)", () => {
  it("attributes the entry with a kit Avatar (initials) and the author's name", () => {
    const { container } = render(
      <JournalEntryView
        body="Arctic Circle!"
        updatedAt={UPDATED}
        author={{ id: "u1", name: "Cam Williams", image: null }}
      />,
    );
    expect(screen.getByText("Arctic Circle!")).toBeInTheDocument();
    expect(screen.getByText("CW")).toBeInTheDocument();
    expect(screen.getByText(/Cam Williams/)).toBeInTheDocument();
    // The time is a real <time> with the ISO timestamp.
    expect(container.querySelector("time")?.getAttribute("dateTime")).toBe(UPDATED.toISOString());
  });

  it("is a kit Card by default (day page) and unframed inside the journal's day card", () => {
    const { container, rerender } = render(
      <JournalEntryView body="x" updatedAt={UPDATED} author={{ id: "u1", name: "Cam", image: null }} />,
    );
    expect(container.firstElementChild?.className).toMatch(/border-2/);
    rerender(
      <JournalEntryView
        body="x"
        updatedAt={UPDATED}
        author={{ id: "u1", name: "Cam", image: null }}
        framed={false}
      />,
    );
    expect(container.firstElementChild?.className ?? "").not.toMatch(/border-2|shadow-hard/);
  });

  it("falls back to the time alone when there is no author", () => {
    const { container } = render(
      <JournalEntryView body="x" updatedAt={UPDATED} author={null} />,
    );
    expect(container.querySelector("time")).toBeTruthy();
  });

  // Task 2 (one TravellerAvatar everywhere): a Traveller's own Display name
  // — not just their sign-in provider name — must show here too, since this
  // view is the one place a Journal entry's author is attributed.
  it("shows the author's Display name, not just their provider name", () => {
    render(
      <JournalEntryView
        body="x"
        updatedAt={UPDATED}
        author={{ id: "u1", name: "Cameron Williams", image: null, displayName: "Cam" }}
      />,
    );
    expect(screen.getByText(/^Cam ·/)).toBeInTheDocument();
    expect(screen.queryByText(/Cameron Williams/)).not.toBeInTheDocument();
  });

  // Journal page's own reported gap: this view previously only ever rendered
  // the initials fallback — an uploaded Profile photo must now show.
  it("renders the author's uploaded Profile photo, not just initials", async () => {
    render(
      <JournalEntryView
        body="x"
        updatedAt={UPDATED}
        author={{
          id: "u1",
          name: "Cam",
          image: null,
          photoKey: "users/u1/photo.png",
          photoUpdatedAt: new Date("2026-01-01T00:00:00Z"),
        }}
      />,
    );
    const img = await screen.findByRole("img");
    expect(img.getAttribute("src")).toMatch(/^\/api\/avatars\/u1/);
  });

  // Fix round 1, Finding 1: spec §K — a day shows every Traveller's note
  // AND photo side by side. The Journal page removed its own shared,
  // ungrouped photo strip in favour of attaching each author's photo(s) to
  // their own entry view.
  describe("photos (fix round 1, Finding 1)", () => {
    const PHOTO = {
      id: "p1",
      filename: "aurora.jpg",
      mime: "image/jpeg",
      size: 1,
      url: "/api/attachments/p1",
      uploadedById: "u1",
      createdAt: UPDATED,
    };

    it("renders no photo grid when there are no photos", () => {
      const { container } = render(
        <JournalEntryView body="x" updatedAt={UPDATED} author={{ id: "u1", name: "Cam", image: null }} />,
      );
      expect(container.querySelectorAll("img")).toHaveLength(0);
    });

    it("renders this author's own photo, alt-texted by filename", () => {
      render(
        <JournalEntryView
          body="x"
          updatedAt={UPDATED}
          author={{ id: "u1", name: "Cam", image: null }}
          photos={[PHOTO]}
        />,
      );
      expect(screen.getByAltText("aurora.jpg")).toBeInTheDocument();
    });

    it("loads the small copy but links to the full photo", () => {
      render(
        <JournalEntryView
          body="x"
          updatedAt={UPDATED}
          author={{ id: "u1", name: "Cam", image: null }}
          photos={[PHOTO]}
        />,
      );
      expect(screen.getByAltText("aurora.jpg")).toHaveAttribute("src", "/api/attachments/p1?size=sm");
      expect(screen.getByRole("link", { name: "View photo aurora.jpg" })).toHaveAttribute("href", "/api/attachments/p1");
    });

    it("renders every legacy photo for an author who has more than one on the same day", () => {
      render(
        <JournalEntryView
          body="x"
          updatedAt={UPDATED}
          author={{ id: "u1", name: "Cam", image: null }}
          photos={[PHOTO, { ...PHOTO, id: "p2", filename: "igloo.jpg" }]}
        />,
      );
      expect(screen.getByAltText("aurora.jpg")).toBeInTheDocument();
      expect(screen.getByAltText("igloo.jpg")).toBeInTheDocument();
    });

    it("loads photos lazily, decodes off the main thread and shows them whole (spec 2026-10-06 §S, 2026-12-03)", () => {
      render(<JournalEntryView body="x" updatedAt={UPDATED} author={{ id: "u1", name: "Cam", image: null }} photos={[PHOTO]} />);
      const img = screen.getByAltText("aurora.jpg");
      expect(img).toHaveAttribute("loading", "lazy");
      expect(img).toHaveAttribute("decoding", "async");
      expect(img).not.toHaveAttribute("width");
      expect(img).not.toHaveAttribute("height");
      expect(img.className).not.toContain("object-cover");
    });

    it("puts the photo in a polaroid, the note after it, and the name and time in the strip", () => {
      const { container } = render(
        <JournalEntryView body="Arctic Circle!" updatedAt={UPDATED} author={{ id: "u1", name: "Cam", image: null }} photos={[PHOTO]} />,
      );
      const frame = container.querySelector('[data-slot="journal-polaroid"]') as HTMLElement;
      const note = screen.getByText("Arctic Circle!");
      expect(frame.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(frame).not.toContainElement(note);
      expect(frame).toContainElement(screen.getByText(/Cam ·/));
      expect(frame.querySelector("time")).toBeTruthy();
      expect(container.querySelector(".\\@container")).toBeTruthy();
      expect(screen.getByAltText("aurora.jpg")).toHaveStyle({ maxHeight: "360px" });
    });

    it("tilts and caps according to its props", () => {
      const { container } = render(
        <JournalEntryView body="x" updatedAt={UPDATED} author={null} photos={[PHOTO]} tilt="right" cap={200} />,
      );
      expect(container.querySelector<HTMLElement>('[data-slot="journal-polaroid"]')?.style.transform).toBe("rotate(1.5deg)");
      expect(screen.getByAltText("aurora.jpg")).toHaveStyle({ maxHeight: "200px" });
    });

    it("gives a photo with no note (blank body) no note element and the capWithoutNote height", () => {
      const { container } = render(
        <JournalEntryView
          body="   "
          updatedAt={UPDATED}
          author={{ id: "u1", name: "Cam", image: null }}
          photos={[PHOTO]}
          cap={200}
          capWithoutNote={300}
        />,
      );
      expect(container.querySelector("p")).toBeNull();
      expect(screen.getByAltText("aurora.jpg")).toHaveStyle({ maxHeight: "300px" });
    });

    it("keeps a no-note photo as narrow as a with-note one while letting it grow taller", () => {
      render(
        <JournalEntryView
          body="   "
          updatedAt={UPDATED}
          author={null}
          photos={[PHOTO]}
          cap={300}
          capWithoutNote={360}
        />,
      );
      const img = screen.getByAltText("aurora.jpg");
      expect(img.style.maxHeight).toBe("360px");
      expect(img.style.maxWidth).toBe("min(100%, 375px)");
    });

    it("limits the polaroid's width beside a note but not when there is no note", () => {
      const wrapperOf = (body: string) => {
        const { container } = render(
          <JournalEntryView body={body} updatedAt={UPDATED} author={null} photos={[PHOTO]} />,
        );
        return container.querySelector('[data-slot="journal-polaroid"]')?.parentElement as HTMLElement;
      };
      expect(wrapperOf("x").classList.contains("@[480px]:max-w-[55%]")).toBe(true);
      expect(wrapperOf("  ").classList.contains("@[480px]:max-w-[55%]")).toBe(false);
    });

    it("centres the note against the photo when they sit side by side", () => {
      const { container } = render(
        <JournalEntryView body="x" updatedAt={UPDATED} author={null} photos={[PHOTO]} />,
      );
      const row = container.querySelector('[data-slot="journal-polaroid"]')?.parentElement?.parentElement as HTMLElement;
      expect(row.classList.contains("@[480px]:flex-row")).toBe(true);
      expect(row.classList.contains("items-center")).toBe(true);
    });

    it("centres a photo-only entry's row, so the polaroid is centred when the row has room", () => {
      const rowOf = (body: string) => {
        const { container } = render(
          <JournalEntryView body={body} updatedAt={UPDATED} author={null} photos={[PHOTO]} />,
        );
        return container.querySelector('[data-slot="journal-polaroid"]')?.parentElement?.parentElement as HTMLElement;
      };
      expect(rowOf("  ").classList.contains("justify-center")).toBe(true);
      expect(rowOf("x").classList.contains("justify-center")).toBe(false);
    });

    it("centres the wrapping row of several photos", () => {
      const { container } = render(
        <JournalEntryView body="" updatedAt={UPDATED} author={null} photos={[PHOTO, { ...PHOTO, id: "p2" }]} />,
      );
      const row = container.querySelector('[data-slot="journal-polaroid"]')?.parentElement?.parentElement as HTMLElement;
      expect(row.classList.contains("flex-wrap")).toBe(true);
      expect(row.classList.contains("justify-center")).toBe(true);
    });

    it("renders no polaroid when there is no photo", () => {
      const { container } = render(
        <JournalEntryView body="x" updatedAt={UPDATED} author={{ id: "u1", name: "Cam", image: null }} />,
      );
      expect(container.querySelector('[data-slot="journal-polaroid"]')).toBeNull();
      expect(screen.getByText("x")).toBeInTheDocument();
    });

    it("gives each legacy photo its own polaroid, with the author only on the first", () => {
      const { container } = render(
        <JournalEntryView
          body="x"
          updatedAt={UPDATED}
          author={{ id: "u1", name: "Cam", image: null }}
          photos={[PHOTO, { ...PHOTO, id: "p2", filename: "igloo.jpg" }]}
        />,
      );
      const frames = container.querySelectorAll('[data-slot="journal-polaroid"]');
      expect(frames).toHaveLength(2);
      expect(frames[0]).toHaveTextContent(/Cam ·/);
      expect(frames[1]).not.toHaveTextContent(/Cam/);
      expect(frames[1].querySelector("time")).toBeTruthy();
    });

    it("renders a photo with no note (empty body) without an empty paragraph", () => {
      const { container } = render(
        <JournalEntryView
          body=""
          updatedAt={UPDATED}
          author={{ id: "u1", name: "Cam", image: null }}
          photos={[PHOTO]}
        />,
      );
      expect(container.querySelector("p")).toBeNull();
      expect(screen.getByAltText("aurora.jpg")).toBeInTheDocument();
    });
  });
});
