import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/server/actions/stops", () => ({
  createStop: vi.fn().mockResolvedValue({ success: true }),
  updateStop: vi.fn().mockResolvedValue({ success: true }),
}));
vi.mock("@/server/actions/attachments", () => ({
  uploadAttachment: vi.fn(),
  deleteAttachment: vi.fn(),
}));
const maps = await vi.hoisted(async () => (await import("@/test/google-maps-mock")).createGoogleMapsMock());
vi.mock("@vis.gl/react-google-maps", () => maps.module);
import { createStop, updateStop } from "@/server/actions/stops";

import { StopFormDialog } from "./stop-form-dialog";

const baseProps = {
  tripId: "trip-1",
  open: true,
  onOpenChange: vi.fn(),
};

describe("StopFormDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    maps.reset();
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY", "k");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("submitting with empty name calls createStop with name '' (no client-side guard — validation is server-side)", async () => {
    // The component has no client-side empty-name guard: it passes the raw value
    // to the server action and relies on server validation to reject it.
    // This test documents and pins that behaviour.
    const user = userEvent.setup();
    render(<StopFormDialog {...baseProps} />);

    // Submit immediately with the name field empty
    await user.click(screen.getByRole("button", { name: /add stop/i }));

    // createStop IS called — empty string reaches the server action
    expect(createStop).toHaveBeenCalledWith(
      "trip-1",
      expect.objectContaining({ mode: "rough", name: "" }),
    );
  });

  it("submitting valid rough-mode input calls createStop with the expected payload", async () => {
    const user = userEvent.setup();
    render(<StopFormDialog {...baseProps} />);

    // Fill in the place name (mode defaults to "rough")
    const nameInput = screen.getByPlaceholderText(/e\.g\. london/i);
    await user.type(nameInput, "Paris");

    await user.click(screen.getByRole("button", { name: /add stop/i }));

    expect(createStop).toHaveBeenCalledWith(
      "trip-1",
      expect.objectContaining({
        mode: "rough",
        name: "Paris",
      }),
    );
  });

  it("a server-returned field error is displayed after submit", async () => {
    // Override createStop to return a field error for this test
    const { createStop: mockCreateStop } = await import("@/server/actions/stops");
    (mockCreateStop as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      success: false,
      errors: { name: ["Name is too short"] },
    });

    const user = userEvent.setup();
    render(<StopFormDialog {...baseProps} />);

    const nameInput = screen.getByPlaceholderText(/e\.g\. london/i);
    await user.type(nameInput, "X");

    await user.click(screen.getByRole("button", { name: /add stop/i }));

    expect(await screen.findByText("Name is too short")).toBeInTheDocument();
  });

  it("a field error wires aria-invalid to the control via the Field error slot", async () => {
    const { createStop: mockCreateStop } = await import("@/server/actions/stops");
    (mockCreateStop as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      success: false,
      errors: { name: ["Name is required"] },
    });

    const user = userEvent.setup();
    render(<StopFormDialog {...baseProps} />);

    await user.click(screen.getByRole("button", { name: /add stop/i }));

    // Error message appears
    expect(await screen.findByText("Name is required")).toBeInTheDocument();
    // Control gets aria-invalid
    const nameInput = screen.getByPlaceholderText(/e\.g\. london/i);
    expect(nameInput).toHaveAttribute("aria-invalid", "true");
  });

  it("a server-returned form-level error appears with role=alert", async () => {
    const { createStop: mockCreateStop } = await import("@/server/actions/stops");
    (mockCreateStop as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      success: false,
      errors: { _: ["Something went wrong on the server"] },
    });

    const user = userEvent.setup();
    render(<StopFormDialog {...baseProps} />);

    await user.click(screen.getByRole("button", { name: /add stop/i }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Something went wrong on the server");
  });

  it("TB-04: shows the ADR 0073 refusal returned under the form-level key", async () => {
    const { updateStop: updateStopMock } = await import("@/server/actions/stops");
    (updateStopMock as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      success: false,
      errors: { _: ["A dated Trip’s only Stop keeps the Trip’s dates."] },
    });

    const LONDON = {
      id: "stop-1", name: "London", country: "United Kingdom", timezone: "Europe/London",
      arriveDate: "2026-07-01", departDate: "2026-07-05", nights: null, pinned: false, sortOrder: 0, notes: null, lat: 51.5, lng: -0.12,
    };

    const user = userEvent.setup();
    render(<StopFormDialog {...baseProps} stop={LONDON} />);

    await user.click(screen.getByRole("button", { name: /save changes/i }));

    expect(await screen.findByText("A dated Trip’s only Stop keeps the Trip’s dates.")).toBeInTheDocument();
  });

  it("is the wide dialog with Place name beside Country (spec 2026-10-05 §D)", () => {
    render(<StopFormDialog {...baseProps} />);
    expect(screen.getByRole("dialog").className.split(/\s+/)).toContain("sm:max-w-dialog-lg");
    const place = screen.getByPlaceholderText(/e\.g\. london/i).closest("[data-pair='place']");
    expect(place).toContainElement(screen.getByPlaceholderText(/e\.g\. united kingdom/i));
    expect(place!.className).toContain("sm:grid-cols-2");
    expect(place!.className).not.toMatch(/(^|\s)grid-cols-2/);
    const rough = screen.getByLabelText(/nights \(rough\)/i).closest("[data-pair='rough']");
    expect(rough).not.toBeNull();
  });

  describe("place search on edit (spec 2026-10-06 §L)", () => {
    const KYOTO = { placeId: "ChIJKyoto", mainText: "Kyoto", secondaryText: "Kyoto, Japan", lat: 35.01, lng: 135.77, formattedAddress: "Kyoto, Japan", countryCode: "jp", country: "Japan" };
    const LONDON = {
      id: "stop-1", name: "London", country: "United Kingdom", timezone: "Europe/London",
      arriveDate: "2026-07-01", departDate: "2026-07-05", nights: null, pinned: false, sortOrder: 0, notes: null, lat: 51.5, lng: -0.12,
    };

    it("a pick sets name, country, point, place ID and timezone", async () => {
      maps.places.predictions = [KYOTO];
      const user = userEvent.setup();
      render(<StopFormDialog {...baseProps} stop={LONDON} />);
      const place = screen.getByPlaceholderText(/e\.g\. london/i);
      await user.clear(place);
      await user.type(place, "Kyo");
      await user.click(await screen.findByRole("option", { name: /Kyoto/ }));
      await waitFor(() => expect(place).toHaveValue("Kyoto"));
      expect(screen.getByPlaceholderText(/e\.g\. united kingdom/i)).toHaveValue("Japan");
      await user.click(screen.getByRole("button", { name: /save changes/i }));
      expect(updateStop).toHaveBeenCalledWith("stop-1", expect.objectContaining({
        mode: "scheduled", name: "Kyoto", country: "Japan", lat: 35.01, lng: 135.77, countryCode: "jp", placeId: "ChIJKyoto", timezone: "Asia/Tokyo",
      }));
    });

    describe("Local travel mode", () => {
      const open = async (user: ReturnType<typeof userEvent.setup>) =>
        user.click(screen.getByRole("combobox", { name: /local travel mode/i }));

      it("shows the inferred Automatic option, Drive or Public transport", async () => {
        const user = userEvent.setup();
        const { unmount } = render(<StopFormDialog {...baseProps} stop={LONDON} inferredLocalMode="DRIVE" />);
        expect(screen.getByRole("combobox", { name: /local travel mode/i })).toHaveTextContent("Automatic (Drive)");
        await open(user);
        expect(await screen.findByRole("option", { name: "Public transport" })).toBeInTheDocument();
        expect(screen.queryByRole("option", { name: "Automatic (Public transport)" })).toBeNull();
        unmount();
        render(<StopFormDialog {...baseProps} stop={LONDON} inferredLocalMode="TRANSIT" />);
        expect(screen.getByRole("combobox", { name: /local travel mode/i })).toHaveTextContent("Automatic (Public transport)");
      });

      it("choosing Drive sends DRIVE; choosing Automatic again sends null", async () => {
        const user = userEvent.setup();
        const { unmount } = render(<StopFormDialog {...baseProps} stop={LONDON} />);
        await open(user);
        await user.click(await screen.findByRole("option", { name: "Drive" }));
        await user.click(screen.getByRole("button", { name: /save changes/i }));
        expect(updateStop).toHaveBeenLastCalledWith("stop-1", expect.objectContaining({ localTravelMode: "DRIVE" }));
        unmount();
        render(<StopFormDialog {...baseProps} stop={{ ...LONDON, localTravelMode: "DRIVE" }} />);
        expect(screen.getByRole("combobox", { name: /local travel mode/i })).toHaveTextContent("Drive");
        await open(user);
        await user.click(await screen.findByRole("option", { name: /^Automatic/ }));
        await user.click(screen.getByRole("button", { name: /save changes/i }));
        expect(updateStop).toHaveBeenLastCalledWith("stop-1", expect.objectContaining({ localTravelMode: null }));
      });

      it("choosing Walk sends WALK and explains the 30 minute rule", async () => {
        const user = userEvent.setup();
        render(<StopFormDialog {...baseProps} stop={LONDON} />);
        expect(screen.queryByText("Walk anything up to 30 minutes, public transport beyond.")).toBeNull();
        await open(user);
        await user.click(await screen.findByRole("option", { name: "Walk" }));
        expect(screen.getByText("Walk anything up to 30 minutes, public transport beyond.")).toBeInTheDocument();
        await user.click(screen.getByRole("button", { name: /save changes/i }));
        expect(updateStop).toHaveBeenLastCalledWith("stop-1", expect.objectContaining({ localTravelMode: "WALK" }));
      });

      it("an unchanged Automatic Stop sends null, so nothing flips", async () => {
        const user = userEvent.setup();
        render(<StopFormDialog {...baseProps} stop={LONDON} />);
        await user.click(screen.getByRole("button", { name: /save changes/i }));
        expect(updateStop).toHaveBeenLastCalledWith("stop-1", expect.objectContaining({ localTravelMode: null }));
      });
    });

    it("a new Stop's pick sends its place ID, and typing after it drops the place", async () => {
      maps.places.predictions = [KYOTO];
      const user = userEvent.setup();
      render(<StopFormDialog {...baseProps} />);
      const place = screen.getByPlaceholderText(/e\.g\. london/i);
      await user.type(place, "Kyo");
      await user.click(await screen.findByRole("option", { name: /Kyoto/ }));
      await waitFor(() => expect(place).toHaveValue("Kyoto"));
      await user.click(screen.getByRole("button", { name: /add stop/i }));
      expect(createStop).toHaveBeenLastCalledWith("trip-1", expect.objectContaining({ name: "Kyoto", placeId: "ChIJKyoto", lat: 35.01, lng: 135.77, countryCode: "jp" }));

      await user.type(place, " Station");
      await user.click(screen.getByRole("button", { name: /add stop/i }));
      const input = vi.mocked(createStop).mock.calls.at(-1)![1];
      expect(input).toEqual(expect.objectContaining({ name: "Kyoto Station" }));
      expect(input).not.toHaveProperty("placeId");
      expect(input).not.toHaveProperty("lat");
    });

    it("typing without picking sends no point, so the save re-geocodes as before", async () => {
      const user = userEvent.setup();
      render(<StopFormDialog {...baseProps} stop={LONDON} />);
      const place = screen.getByPlaceholderText(/e\.g\. london/i);
      await user.clear(place);
      await user.type(place, "Leeds");
      await user.click(screen.getByRole("button", { name: /save changes/i }));
      const input = vi.mocked(updateStop).mock.calls[0][1];
      expect(input).toEqual(expect.objectContaining({ name: "Leeds" }));
      expect(input).not.toHaveProperty("lat");
      expect(input).not.toHaveProperty("placeId");
    });

    it("editing Country after a pick drops the picked point, so the save re-geocodes", async () => {
      maps.places.predictions = [KYOTO];
      const user = userEvent.setup();
      render(<StopFormDialog {...baseProps} stop={LONDON} />);
      const place = screen.getByPlaceholderText(/e\.g\. london/i);
      await user.clear(place);
      await user.type(place, "Kyo");
      await user.click(await screen.findByRole("option", { name: /Kyoto/ }));
      await waitFor(() => expect(place).toHaveValue("Kyoto"));
      const country = screen.getByPlaceholderText(/e\.g\. united kingdom/i);
      await user.clear(country);
      await user.type(country, "China");
      await user.click(screen.getByRole("button", { name: /save changes/i }));
      const input = vi.mocked(updateStop).mock.calls[0][1];
      expect(input).toEqual(expect.objectContaining({ name: "Kyoto", country: "China" }));
      expect(input).not.toHaveProperty("lat");
      expect(input).not.toHaveProperty("lng");
      expect(input).not.toHaveProperty("countryCode");
      expect(input).not.toHaveProperty("placeId");
    });

    it("an edit that empties Notes and Country sends them as null (PATCH)", async () => {
      const user = userEvent.setup();
      render(<StopFormDialog {...baseProps} stop={{ ...LONDON, notes: "near the station" }} />);
      await user.clear(screen.getByPlaceholderText(/e\.g\. united kingdom/i));
      await user.clear(screen.getByDisplayValue("near the station"));
      await user.click(screen.getByRole("button", { name: /save changes/i }));
      expect(updateStop).toHaveBeenCalledWith("stop-1", expect.objectContaining({ notes: null, country: null }));
    });

    const BRISBANE = { placeId: "ChIJBrisbane", mainText: "Brisbane", secondaryText: "QLD, Australia", lat: -27.47, lng: 153.03, formattedAddress: "Brisbane QLD, Australia", countryCode: "au", country: "Australia" };

    it("a pick previews the zone at the picked point once the lookup loads (F3)", async () => {
      maps.places.predictions = [BRISBANE];
      const user = userEvent.setup();
      render(<StopFormDialog {...baseProps} stop={LONDON} />);
      const place = screen.getByPlaceholderText(/e\.g\. london/i);
      await user.clear(place);
      await user.type(place, "Bris");
      await user.click(await screen.findByRole("option", { name: /Brisbane/ }));
      await waitFor(() => expect(place).toHaveValue("Brisbane"));
      // Radix mirrors every TIMEZONES label into a hidden, aria-hidden native
      // <select> (for browser autofill) that `getByText` can't tell apart
      // from the visible trigger, so the trigger is found by role instead —
      // the same `getAllByRole("combobox")` pattern already used above
      // (~:222) to pick out a Select trigger from a plain text input.
      await waitFor(() => {
        const tzTrigger = screen.getAllByRole("combobox").find((el) => el.textContent?.includes("Brisbane"));
        expect(tzTrigger).toHaveTextContent("Brisbane (AEST)");
      });
      await user.click(screen.getByRole("button", { name: /save changes/i }));
      expect(updateStop).toHaveBeenCalledWith("stop-1", expect.objectContaining({
        name: "Brisbane", countryCode: "au", lat: -27.47, lng: 153.03, placeId: "ChIJBrisbane", timezone: "Australia/Brisbane",
      }));
    });

    it("a lookup still in flight never overwrites a zone typed into the Country field after the pick", async () => {
      maps.places.predictions = [BRISBANE];
      const user = userEvent.setup();
      render(<StopFormDialog {...baseProps} stop={LONDON} />);
      const place = screen.getByPlaceholderText(/e\.g\. london/i);
      await user.clear(place);
      await user.type(place, "Bris");
      await user.click(await screen.findByRole("option", { name: /Brisbane/ }));
      await waitFor(() => expect(place).toHaveValue("Brisbane"));
      const country = screen.getByPlaceholderText(/e\.g\. united kingdom/i);
      await user.clear(country);
      await user.type(country, "Japan");
      await import("@/lib/tz-point"); // let any pending lookup settle
      await user.click(screen.getByRole("button", { name: /save changes/i }));
      expect(updateStop).toHaveBeenCalledWith("stop-1", expect.objectContaining({ country: "Japan", timezone: "Asia/Tokyo" }));
    });

    it("labels the modes like the add sheet: Exact dates / Roughly", () => {
      render(<StopFormDialog {...baseProps} />);
      expect(screen.getByRole("radio", { name: "Exact dates" })).toBeInTheDocument();
      expect(screen.getByRole("radio", { name: "Roughly" })).toBeInTheDocument();
    });

    it("the mode toggle uses the ink tone like Add a stop", () => {
      render(<StopFormDialog {...baseProps} />);
      expect(screen.getByRole("radio", { name: "Exact dates" }).className).toContain("data-[state=on]:bg-primary");
    });

    it("editing a dated Trip's only Stop offers no Roughly and says why (ADR 0073)", () => {
      render(<StopFormDialog {...baseProps} stop={LONDON} loneOnDatedTrip tripStartDate="2026-07-01" tripEndDate="2026-07-05" />);
      expect(screen.queryByRole("radio", { name: "Roughly" })).not.toBeInTheDocument();
      expect(screen.queryByRole("radio", { name: "Exact dates" })).not.toBeInTheDocument();
      expect(screen.getByText("Your only Stop takes the Trip’s dates. Add a second Stop to split them.")).toBeInTheDocument();
    });

    it("editing a Stop without the flag keeps the Exact dates / Roughly toggle", () => {
      render(<StopFormDialog {...baseProps} stop={LONDON} tripStartDate="2026-07-01" tripEndDate="2026-07-05" />);
      expect(screen.getByRole("radio", { name: "Roughly" })).toBeInTheDocument();
      expect(screen.queryByText(/Your only Stop takes the Trip’s dates/)).not.toBeInTheDocument();
    });
  });

  it("asks before discarding typed changes on Escape (spec 2026-10-06 §M)", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<StopFormDialog {...baseProps} onOpenChange={onOpenChange} />);
    await user.type(screen.getByPlaceholderText(/e\.g\. london/i), "Rome");
    await user.keyboard("{Escape}");
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(screen.getByText("Discard changes?")).toBeInTheDocument();
  });
});

describe("StopFormDialog: ordinary add and edit send exactly what was typed", () => {
  beforeEach(() => vi.clearAllMocks());

  it("an ordinary add sends the exact create input", async () => {
    const user = userEvent.setup();
    render(<StopFormDialog {...baseProps} />);
    await user.type(screen.getByPlaceholderText(/e\.g\. london/i), "Paris");
    await user.type(screen.getByPlaceholderText(/e\.g\. united kingdom/i), "France");
    const nights = screen.getByLabelText(/nights \(rough\)/i);
    await user.clear(nights);
    await user.type(nights, "3");
    await user.type(screen.getByPlaceholderText(/any notes about this stop/i), "Near the Seine");
    await user.click(screen.getByRole("button", { name: /add stop/i }));
    expect(vi.mocked(createStop).mock.calls).toStrictEqual([
      ["trip-1", { mode: "rough", name: "Paris", country: "France", nights: 3, notes: "Near the Seine" }],
    ]);
    expect(updateStop).not.toHaveBeenCalled();
  });

  it("an ordinary add with exact dates sends the dates the form was opened with", async () => {
    const user = userEvent.setup();
    render(
      <StopFormDialog
        {...baseProps}
        tripStartDate="2026-12-01"
        tripEndDate="2026-12-20"
        defaultArriveDate="2026-12-03"
        defaultDepartDate="2026-12-06"
      />,
    );
    await user.click(screen.getByRole("radio", { name: "Exact dates" }));
    await user.type(screen.getByPlaceholderText(/e\.g\. london/i), "Lisbon");
    await user.type(screen.getByPlaceholderText(/e\.g\. united kingdom/i), "Portugal");
    await user.click(screen.getByRole("button", { name: /add stop/i }));
    expect(vi.mocked(createStop).mock.calls).toStrictEqual([
      ["trip-1", { mode: "scheduled", name: "Lisbon", country: "Portugal", timezone: "Europe/Lisbon", arriveDate: "2026-12-03", departDate: "2026-12-06", notes: undefined }],
    ]);
    expect(updateStop).not.toHaveBeenCalled();
  });

  it("an ordinary add with exact dates and no default dates sends empty dates and the unchosen zone", async () => {
    const user = userEvent.setup();
    render(<StopFormDialog {...baseProps} tripStartDate="2026-12-01" tripEndDate="2026-12-20" />);
    await user.click(screen.getByRole("radio", { name: "Exact dates" }));
    await user.type(screen.getByPlaceholderText(/e\.g\. london/i), "Lisbon");
    await user.click(screen.getByRole("button", { name: /add stop/i }));
    expect(vi.mocked(createStop).mock.calls).toStrictEqual([
      ["trip-1", { mode: "scheduled", name: "Lisbon", country: undefined, timezone: "UTC", arriveDate: "", departDate: "", notes: undefined }],
    ]);
    expect(updateStop).not.toHaveBeenCalled();
  });

  it("an ordinary edit sends the exact patch", async () => {
    const user = userEvent.setup();
    render(
      <StopFormDialog
        {...baseProps}
        stop={{
          id: "stop-1", name: "London", country: "United Kingdom", timezone: "Europe/London",
          arriveDate: "2026-07-01", departDate: "2026-07-05", nights: null, pinned: false, sortOrder: 0, notes: "Old note", lat: 51.5, lng: -0.12,
        }}
      />,
    );
    const notes = screen.getByDisplayValue("Old note");
    await user.clear(notes);
    await user.type(notes, "Near the station");
    await user.click(screen.getByRole("button", { name: /save changes/i }));
    expect(vi.mocked(updateStop).mock.calls).toStrictEqual([
      ["stop-1", {
        mode: "scheduled", name: "London", country: "United Kingdom", timezone: "Europe/London",
        arriveDate: "2026-07-01", departDate: "2026-07-05", notes: "Near the station", localTravelMode: null,
      }],
    ]);
    expect(createStop).not.toHaveBeenCalled();
  });
});
