import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TripDetailsForm } from "./trip-details-form";

const whatIf = vi.hoisted(() => ({ hidden: false }));
vi.mock("@/lib/what-if", () => ({
  get WHAT_IF_PLANS_HIDDEN() {
    return whatIf.hidden;
  },
}));

const mock = await vi.hoisted(async () => (await import("@/test/google-maps-mock")).createGoogleMapsMock());
vi.mock("@vis.gl/react-google-maps", () => mock.module);

const updateMock = vi.fn();
const setForksEnabledMock = vi.fn();
vi.mock("@/server/actions/trips", () => ({
  updateTrip: (...args: unknown[]) => updateMock(...args),
  setForksEnabled: (...args: unknown[]) => setForksEnabledMock(...args),
}));

const replaceMock = vi.fn();
const refreshMock = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: replaceMock, refresh: refreshMock }),
  usePathname: () => "/trips/old-name/settings",
}));

describe("TripDetailsForm", () => {
  beforeEach(() => {
    updateMock.mockReset().mockResolvedValue({ success: true });
    replaceMock.mockReset();
    refreshMock.mockReset();
  });

  it("submits the hard end date along with the other fields", async () => {
    render(
      <TripDetailsForm
        tripId="t1"
        defaultValues={{ name: "Trip", startDate: "2026-07-01", endDate: "2026-07-10", hardEndDate: "2026-07-15", homeCurrency: "AUD" }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));
    await waitFor(() =>
      expect(updateMock).toHaveBeenCalledWith("t1", expect.objectContaining({ hardEndDate: "2026-07-15" })),
    );
    expect(updateMock).toHaveBeenCalledTimes(1);
  });

  it("submits an empty hard end date when cleared", async () => {
    render(
      <TripDetailsForm
        tripId="t1"
        defaultValues={{ name: "Trip", startDate: "2026-07-01", endDate: "2026-07-10", hardEndDate: "", homeCurrency: "AUD" }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));
    await waitFor(() => expect(updateMock).toHaveBeenCalledTimes(1));
    expect(updateMock).toHaveBeenCalledWith("t1", expect.objectContaining({ hardEndDate: "" }));
  });

  it("submits home base name and round-trip toggle", async () => {
    render(
      <TripDetailsForm
        tripId="t1"
        defaultValues={{ name: "Europe", startDate: "", endDate: "", hardEndDate: "", homeCurrency: "AUD", homeName: "", roundTrip: true }}
      />,
    );
    await userEvent.type(screen.getByLabelText(/home base/i), "Sydney");
    await userEvent.click(screen.getByRole("checkbox", { name: /nudge me to book a flight home/i })); // toggle off
    await userEvent.click(screen.getByRole("button", { name: /save/i }));
    await waitFor(() =>
      expect(updateMock).toHaveBeenCalledWith("t1", expect.objectContaining({ homeName: "Sydney", roundTrip: false }))
    );
  });

  it("submits the Home address typed under the Home base", async () => {
    render(
      <TripDetailsForm
        tripId="t1"
        defaultValues={{ name: "Europe", startDate: "", endDate: "", hardEndDate: "", homeCurrency: "AUD", homeName: "Brisbane", homeAddress: "" }}
      />,
    );
    await userEvent.type(screen.getByLabelText(/home address/i), "1 Test St, Southport QLD");
    await userEvent.click(screen.getByRole("button", { name: /save/i }));
    await waitFor(() =>
      expect(updateMock).toHaveBeenCalledWith("t1", expect.objectContaining({ homeName: "Brisbane", homeAddress: "1 Test St, Southport QLD" })),
    );
  });

  it("starts from the saved Home address and submits it empty once cleared", async () => {
    render(
      <TripDetailsForm
        tripId="t1"
        defaultValues={{ name: "Europe", startDate: "", endDate: "", hardEndDate: "", homeCurrency: "AUD", homeName: "Brisbane", homeAddress: "1 Test St" }}
      />,
    );
    const field = screen.getByLabelText(/home address/i);
    expect(field).toHaveValue("1 Test St");
    await userEvent.clear(field);
    await userEvent.click(screen.getByRole("button", { name: /save/i }));
    await waitFor(() => expect(updateMock).toHaveBeenCalledWith("t1", expect.objectContaining({ homeAddress: "" })));
  });

  it("draws Round trip with the kit Checkbox, not the browser's native box (LA-199)", () => {
    render(
      <TripDetailsForm
        tripId="t1"
        defaultValues={{ name: "Trip", startDate: "2026-07-01", endDate: "2026-07-10", hardEndDate: "", homeCurrency: "AUD", roundTrip: true }}
      />,
    );
    const box = screen.getByRole("checkbox", { name: /nudge me to book a flight home/i });
    expect(box).toHaveAttribute("name", "roundTrip");
    expect(box).toBeChecked();
    expect(box.className).toMatch(/\bsr-only\b/); // the primitive hides the native control…
    const drawn = box.nextElementSibling!; // …and draws its own 24px square
    expect(drawn.className).toMatch(/\bsize-6\b/);
    expect(drawn.className).toMatch(/\bborder-2\b/);
    expect(drawn.className).toMatch(/\bpeer-checked:bg-primary\b/);
  });

  describe("while What-if plans are hidden", () => {
    beforeEach(() => {
      whatIf.hidden = true;
    });
    afterEach(() => {
      whatIf.hidden = false;
    });

    it("renders no What-if plans switch, even when the trip has them on", () => {
      render(
        <TripDetailsForm
          tripId="t1"
          defaultValues={{ name: "Trip", startDate: "", endDate: "", hardEndDate: "", homeCurrency: "AUD", forksEnabled: true }}
        />,
      );
      expect(screen.queryByRole("switch", { name: /what-if plans/i })).not.toBeInTheDocument();
      expect(screen.queryByText(/what-if/i)).not.toBeInTheDocument();
    });
  });

  describe("Plan variants switch", () => {
    beforeEach(() => setForksEnabledMock.mockReset().mockResolvedValue({ success: true }));

    it("is off by default and turning it on calls setForksEnabled(tripId, true)", async () => {
      render(
        <TripDetailsForm
          tripId="t1"
          defaultValues={{ name: "Trip", startDate: "", endDate: "", hardEndDate: "", homeCurrency: "AUD" }}
        />,
      );
      const toggle = screen.getByRole("switch", { name: /what-if plans/i });
      expect(toggle).toHaveAttribute("aria-checked", "false");
      expect(screen.getByText("Keep what-if plans beside the real plan. Off by default.")).toBeInTheDocument();

      await userEvent.click(toggle);

      await waitFor(() => expect(setForksEnabledMock).toHaveBeenCalledWith("t1", true));
      expect(updateMock).not.toHaveBeenCalled();
      await waitFor(() => expect(toggle).toHaveAttribute("aria-checked", "true"));
    });

    it("turning it off calls setForksEnabled(tripId, false)", async () => {
      render(
        <TripDetailsForm
          tripId="t1"
          defaultValues={{ name: "Trip", startDate: "", endDate: "", hardEndDate: "", homeCurrency: "AUD", forksEnabled: true }}
        />,
      );
      const toggle = screen.getByRole("switch", { name: /what-if plans/i });
      expect(toggle).toHaveAttribute("aria-checked", "true");
      await userEvent.click(toggle);
      await waitFor(() => expect(setForksEnabledMock).toHaveBeenCalledWith("t1", false));
    });

    it("reverts the switch and shows the error when the action fails", async () => {
      setForksEnabledMock.mockResolvedValue({ success: false, errors: { _: ["Nope"] } });
      render(
        <TripDetailsForm
          tripId="t1"
          defaultValues={{ name: "Trip", startDate: "", endDate: "", hardEndDate: "", homeCurrency: "AUD" }}
        />,
      );
      const toggle = screen.getByRole("switch", { name: /what-if plans/i });
      await userEvent.click(toggle);
      expect(await screen.findByText("Nope")).toBeInTheDocument();
      expect(toggle).toHaveAttribute("aria-checked", "false");
    });
  });

  it("after a rename, moves the address bar to the new slug without a second refresh (ADR 0064)", async () => {
    updateMock.mockResolvedValueOnce({ success: true, slug: "new-name" });
    render(<TripDetailsForm tripId="t1" defaultValues={{ name: "New name", startDate: "2026-07-01", endDate: "2026-07-10", hardEndDate: "", homeCurrency: "AUD" }} />);
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));
    await waitFor(() => expect(replaceMock).toHaveBeenCalledWith("/trips/new-name/settings"));
    expect(refreshMock).not.toHaveBeenCalled();
  });
  it("does not navigate when the slug is unchanged", async () => {
    updateMock.mockResolvedValueOnce({ success: true, slug: "old-name" });
    render(<TripDetailsForm tripId="t1" defaultValues={{ name: "Old name", startDate: "2026-07-01", endDate: "2026-07-10", hardEndDate: "", homeCurrency: "AUD" }} />);
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));
    await waitFor(() => expect(updateMock).toHaveBeenCalled());
    expect(replaceMock).not.toHaveBeenCalled();
  });
});

// Task 5: Home base timezone picker (spec 2026-10-14)
describe("Home base timezone picker", () => {
  it("renders Home base timezone with Australia/Brisbane selected when the Home base has a saved zone", () => {
    render(
      <TripDetailsForm
        tripId="t1"
        defaultValues={{
          name: "Trip",
          startDate: "",
          endDate: "",
          hardEndDate: "",
          homeCurrency: "AUD",
          homeName: "Gold Coast",
          homeTimezone: "Australia/Brisbane",
        }}
      />,
    );
    const picker = screen.getByRole("combobox", { name: /home base timezone/i });
    expect(picker).toHaveTextContent(/Brisbane/i);
  });

  it("shows no Home base timezone field when the Home base is empty, and reveals it once a Home base is typed", async () => {
    render(
      <TripDetailsForm
        tripId="t1"
        defaultValues={{
          name: "Trip",
          startDate: "",
          endDate: "",
          hardEndDate: "",
          homeCurrency: "AUD",
          homeName: "",
        }}
      />,
    );
    expect(screen.queryByRole("combobox", { name: /home base timezone/i })).not.toBeInTheDocument();

    await userEvent.type(screen.getByLabelText(/home base/i), "Sydney");

    expect(screen.getByRole("combobox", { name: /home base timezone/i })).toBeInTheDocument();
  });

  it("submits the picked Home base timezone when the Traveller changed the picker", async () => {
    render(
      <TripDetailsForm
        tripId="t1"
        defaultValues={{
          name: "Trip",
          startDate: "",
          endDate: "",
          hardEndDate: "",
          homeCurrency: "AUD",
          homeName: "Gold Coast",
          homeTimezone: "",
        }}
      />,
    );

    await userEvent.click(screen.getByRole("combobox", { name: /home base timezone/i }));
    await userEvent.click(await screen.findByRole("option", { name: /Brisbane/i }));

    await userEvent.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() =>
      expect(updateMock).toHaveBeenCalledWith("t1", expect.objectContaining({ homeTimezone: "Australia/Brisbane" })),
    );
  });

  it("submits an empty homeTimezone when the Home base is renamed but the picker itself is untouched", async () => {
    render(
      <TripDetailsForm
        tripId="t1"
        defaultValues={{
          name: "Trip",
          startDate: "",
          endDate: "",
          hardEndDate: "",
          homeCurrency: "AUD",
          homeName: "Gold Coast",
          homeTimezone: "Australia/Brisbane",
        }}
      />,
    );

    const homeBaseInput = screen.getByLabelText(/^home base$/i);
    await userEvent.clear(homeBaseInput);
    await userEvent.type(homeBaseInput, "Vienna");

    await userEvent.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() =>
      expect(updateMock).toHaveBeenCalledWith("t1", expect.objectContaining({ homeName: "Vienna", homeTimezone: "" })),
    );
  });

  it("does not resend a stale picked zone on a later rename in the same session, after a successful save", async () => {
    render(
      <TripDetailsForm
        tripId="t1"
        defaultValues={{
          name: "Trip",
          startDate: "",
          endDate: "",
          hardEndDate: "",
          homeCurrency: "AUD",
          homeName: "Gold Coast",
          homeTimezone: "",
        }}
      />,
    );

    // Touch the picker and save — the touched zone is sent and the save succeeds.
    await userEvent.click(screen.getByRole("combobox", { name: /home base timezone/i }));
    await userEvent.click(await screen.findByRole("option", { name: /Brisbane/i }));
    await userEvent.click(screen.getByRole("button", { name: /save/i }));
    // Wait for the save to fully settle (not just for the call to fire) so the
    // form is no longer disabled before the next interaction.
    await screen.findByText(/saved!/i);
    await waitFor(() => expect(screen.getByLabelText(/^home base$/i)).not.toBeDisabled());
    expect(updateMock).toHaveBeenCalledWith("t1", expect.objectContaining({ homeTimezone: "Australia/Brisbane" }));

    // The picker keeps showing the saved value.
    expect(screen.getByRole("combobox", { name: /home base timezone/i })).toHaveTextContent(/Brisbane/i);

    // A later rename, without touching the picker again, must not resend it —
    // otherwise it would win server-side and block the re-guess (spec A3).
    const callsBeforeRename = updateMock.mock.calls.length;
    const homeBaseInput = screen.getByLabelText(/^home base$/i);
    await userEvent.clear(homeBaseInput);
    await userEvent.type(homeBaseInput, "Vienna");
    await userEvent.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() => expect(updateMock.mock.calls.length).toBeGreaterThan(callsBeforeRename));
    const lastCall = updateMock.mock.calls.at(-1)!;
    expect(lastCall).toEqual(["t1", expect.objectContaining({ homeName: "Vienna", homeTimezone: "" })]);
  });

  it("after a rename re-derives the zone on the server, the picker shows the saved zone", async () => {
    updateMock.mockResolvedValue({ success: true, homeTimezone: "Europe/Vienna" });
    render(
      <TripDetailsForm
        tripId="t1"
        defaultValues={{
          name: "Trip",
          startDate: "",
          endDate: "",
          hardEndDate: "",
          homeCurrency: "AUD",
          homeName: "Gold Coast",
          homeTimezone: "Australia/Brisbane",
        }}
      />,
    );
    const homeBaseInput = screen.getByLabelText(/^home base$/i);
    await userEvent.clear(homeBaseInput);
    await userEvent.type(homeBaseInput, "Vienna");
    await userEvent.click(screen.getByRole("button", { name: /save/i }));
    await screen.findByText(/saved!/i);
    expect(screen.getByRole("combobox", { name: /home base timezone/i })).toHaveTextContent(/Vienna/i);
  });
});


describe("Home base place picks", () => {
  const SYDNEY = { placeId: "ChIJSydney", mainText: "Sydney", secondaryText: "New South Wales, Australia", lat: -33.87, lng: 151.21, countryCode: "au", country: "Australia" };
  const values = { name: "Trip", startDate: "", endDate: "", hardEndDate: "", homeCurrency: "AUD", homeName: "Perth" };

  beforeEach(() => {
    updateMock.mockReset().mockResolvedValue({ success: true });
    mock.reset();
    mock.places.predictions = [SYDNEY];
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY", "k");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("picking a Home base sends homePlaceId and coordinates", async () => {
    render(<TripDetailsForm tripId="t1" defaultValues={values} />);
    const field = screen.getByRole("combobox", { name: "Home base" });
    await userEvent.clear(field);
    await userEvent.type(field, "Syd");
    await screen.findByRole("option", { name: /Sydney/ });
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(field).toHaveValue("Sydney"));
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));
    await waitFor(() =>
      expect(updateMock).toHaveBeenCalledWith("t1", expect.objectContaining({ homeName: "Sydney", homePlaceId: "ChIJSydney", homeLat: -33.87, homeLng: 151.21, homeCountryCode: "au" })),
    );
  });

  it("picking a Home address sends the picked point, and typing after the pick drops it", async () => {
    const ADDRESS = { ...SYDNEY, placeId: "ChIJHouse", mainText: "1 Test St", secondaryText: "Southport QLD, Australia", lat: -27.97, lng: 153.41 };
    mock.places.predictions = [ADDRESS];
    render(<TripDetailsForm tripId="t1" defaultValues={{ ...values, homeAddress: "" }} />);
    const field = screen.getByRole("combobox", { name: "Home address" });
    await userEvent.type(field, "1 Test");
    await screen.findByRole("option", { name: /1 Test St/ });
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(field).not.toHaveValue("1 Test"));
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));
    await waitFor(() =>
      expect(updateMock).toHaveBeenCalledWith("t1", expect.objectContaining({ homeAddressPlaceId: "ChIJHouse", homeAddressLat: -27.97, homeAddressLng: 153.41 })),
    );

    await waitFor(() => expect(field).toBeEnabled());
    await userEvent.type(field, "x");
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));
    await waitFor(() => expect(updateMock).toHaveBeenCalledTimes(2));
    expect(updateMock.mock.calls[1][1]).not.toHaveProperty("homeAddressPlaceId");
  });

  it("an unchanged Home base never resends a place, and typing after a pick drops it", async () => {
    render(<TripDetailsForm tripId="t1" defaultValues={values} />);
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));
    await waitFor(() => expect(updateMock).toHaveBeenCalledTimes(1));
    expect(updateMock.mock.calls[0][1]).not.toHaveProperty("homePlaceId");

    const field = screen.getByRole("combobox", { name: "Home base" });
    await waitFor(() => expect(field).toBeEnabled());
    await userEvent.clear(field);
    await userEvent.type(field, "Syd");
    await screen.findByRole("option", { name: /Sydney/ });
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(field).toHaveValue("Sydney"));
    await userEvent.type(field, "x");
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));
    await waitFor(() => expect(updateMock).toHaveBeenCalledTimes(2));
    expect(updateMock.mock.calls[1][1]).toMatchObject({ homeName: "Sydneyx" });
    expect(updateMock.mock.calls[1][1]).not.toHaveProperty("homePlaceId");
  });
});
