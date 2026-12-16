import { describe, expect, it } from "vitest";
import { mapsUrl, appleMapsUrl, googleDirectionsUrl, appleDirectionsUrl, directionsFromHereUrl, directionsBackUrl } from "./maps";

// ---------------------------------------------------------------------------
// mapsUrl
// ---------------------------------------------------------------------------

describe("mapsUrl", () => {
  it("returns null when all params are empty", () => {
    expect(mapsUrl({})).toBeNull();
    expect(mapsUrl({ lat: null, lng: null, address: null, label: null })).toBeNull();
  });

  it("uses lat/lng when both are present", () => {
    const url = mapsUrl({ lat: 48.8566, lng: 2.3522, address: "Paris", label: "Paris, France" });
    expect(url).toBe("https://www.google.com/maps/search/?api=1&query=48.8566%2C2.3522");
  });

  it("ignores lat/lng if only one is present — falls back to address", () => {
    const url = mapsUrl({ lat: 48.8566, lng: null, address: "Paris, France" });
    expect(url).toBe("https://www.google.com/maps/search/?api=1&query=Paris%2C%20France");
  });

  it("uses address when lat/lng are absent", () => {
    const url = mapsUrl({ address: "10 Downing Street, London" });
    expect(url).toBe("https://www.google.com/maps/search/?api=1&query=10%20Downing%20Street%2C%20London");
  });

  it("falls back to label when address is absent", () => {
    const url = mapsUrl({ label: "Eiffel Tower" });
    expect(url).toBe("https://www.google.com/maps/search/?api=1&query=Eiffel%20Tower");
  });

  it("encodes special characters in the query", () => {
    const url = mapsUrl({ address: "Café & Bistro, Zürich" });
    expect(url).not.toBeNull();
    // The URL should contain an encoded form — no raw & or spaces
    expect(url!).not.toContain(" ");
    expect(url!).toContain("%26");
  });

  it("lat/lng wins over address when both present", () => {
    const url = mapsUrl({ lat: 51.5074, lng: -0.1278, address: "London" });
    expect(url).toContain("51.5074");
    expect(url).not.toContain("London");
  });

  it("address wins over label when both present but no coords", () => {
    const url = mapsUrl({ address: "The Address", label: "The Label" });
    expect(url).toContain("The%20Address");
    expect(url).not.toContain("The%20Label");
  });
});

// ---------------------------------------------------------------------------
// appleMapsUrl
// ---------------------------------------------------------------------------

describe("appleMapsUrl", () => {
  it("returns null when all params are empty", () => {
    expect(appleMapsUrl({})).toBeNull();
    expect(appleMapsUrl({ lat: null, lng: null, address: null, label: null })).toBeNull();
  });

  it("uses ll param when lat/lng are present", () => {
    const url = appleMapsUrl({ lat: 48.8566, lng: 2.3522 });
    expect(url).toContain("https://maps.apple.com/");
    expect(url).toContain("ll=");
    expect(url).toContain("48.8566");
  });

  it("includes label as q param when lat/lng + label provided", () => {
    const url = appleMapsUrl({ lat: 48.8566, lng: 2.3522, label: "Paris" });
    expect(url).toContain("q=Paris");
    expect(url).toContain("ll=");
  });

  it("uses q param from address when no coords", () => {
    const url = appleMapsUrl({ address: "123 Main St, Sydney" });
    expect(url).toBe("https://maps.apple.com/?q=123%20Main%20St%2C%20Sydney");
  });

  it("falls back to label when address is absent and no coords", () => {
    const url = appleMapsUrl({ label: "Colosseum" });
    expect(url).toBe("https://maps.apple.com/?q=Colosseum");
  });

  it("encodes special characters", () => {
    const url = appleMapsUrl({ address: "Rue de la Paix & Co, Paris" });
    expect(url).not.toBeNull();
    expect(url!).not.toContain(" ");
  });

  it("lat/lng wins over address when both present", () => {
    const url = appleMapsUrl({ lat: 41.9028, lng: 12.4964, address: "Rome" });
    expect(url).toContain("ll=");
    expect(url).not.toContain("q=Rome");
  });
});

// ---------------------------------------------------------------------------
// googleDirectionsUrl
// ---------------------------------------------------------------------------

describe("googleDirectionsUrl", () => {
  it("returns null when fewer than 2 points resolve", () => {
    expect(googleDirectionsUrl([])).toBeNull();
    expect(googleDirectionsUrl([{ lat: 48.8566, lng: 2.3522 }])).toBeNull();
    // Unresolvable points (no lat/lng/address/label) don't count
    expect(googleDirectionsUrl([{}, {}])).toBeNull();
  });

  it("2-point: sets origin and destination from coords", () => {
    const url = googleDirectionsUrl([
      { lat: 48.8566, lng: 2.3522 },
      { lat: 51.5074, lng: -0.1278 },
    ]);
    expect(url).not.toBeNull();
    const parsed = new URL(url!);
    expect(parsed.searchParams.get("origin")).toBe("48.8566,2.3522");
    expect(parsed.searchParams.get("destination")).toBe("51.5074,-0.1278");
    expect(parsed.searchParams.get("waypoints")).toBeNull();
    expect(parsed.searchParams.get("api")).toBe("1");
    expect(parsed.origin + parsed.pathname).toBe("https://www.google.com/maps/dir/");
  });

  it("3-point: middle goes into waypoints, last is destination", () => {
    const url = googleDirectionsUrl([
      { lat: 48.8566, lng: 2.3522 },
      { lat: 45.4642, lng: 9.19 },
      { lat: 41.9028, lng: 12.4964 },
    ]);
    expect(url).not.toBeNull();
    const parsed = new URL(url!);
    expect(parsed.searchParams.get("origin")).toBe("48.8566,2.3522");
    expect(parsed.searchParams.get("destination")).toBe("41.9028,12.4964");
    expect(parsed.searchParams.get("waypoints")).toBe("45.4642,9.19");
  });

  it("multiple waypoints are joined with |", () => {
    const url = googleDirectionsUrl([
      { lat: 0, lng: 0 },
      { lat: 1, lng: 1 },
      { lat: 2, lng: 2 },
      { lat: 3, lng: 3 },
    ]);
    expect(url).not.toBeNull();
    const parsed = new URL(url!);
    expect(parsed.searchParams.get("waypoints")).toBe("1,1|2,2");
  });

  it("text-only points use address as token", () => {
    const url = googleDirectionsUrl([
      { address: "Paris, France" },
      { address: "London, UK" },
    ]);
    expect(url).not.toBeNull();
    const parsed = new URL(url!);
    expect(parsed.searchParams.get("origin")).toBe("Paris, France");
    expect(parsed.searchParams.get("destination")).toBe("London, UK");
  });

  it("falls back to label when no address and no coords", () => {
    const url = googleDirectionsUrl([
      { label: "Eiffel Tower" },
      { label: "Big Ben" },
    ]);
    expect(url).not.toBeNull();
    const parsed = new URL(url!);
    expect(parsed.searchParams.get("origin")).toBe("Eiffel Tower");
    expect(parsed.searchParams.get("destination")).toBe("Big Ben");
  });

  it("skips unresolvable points in token list", () => {
    // Only 1 resolvable point → null
    const url = googleDirectionsUrl([
      { lat: 48.8566, lng: 2.3522 },
      {},
    ]);
    expect(url).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// appleDirectionsUrl
// ---------------------------------------------------------------------------

describe("appleDirectionsUrl", () => {
  it("returns null when fewer than 2 points resolve", () => {
    expect(appleDirectionsUrl([])).toBeNull();
    expect(appleDirectionsUrl([{ lat: 48.8566, lng: 2.3522 }])).toBeNull();
    expect(appleDirectionsUrl([{}, {}])).toBeNull();
  });

  it("2-point: sets saddr and daddr from coords", () => {
    const url = appleDirectionsUrl([
      { lat: 48.8566, lng: 2.3522 },
      { lat: 51.5074, lng: -0.1278 },
    ]);
    expect(url).not.toBeNull();
    const parsed = new URL(url!);
    expect(parsed.searchParams.get("saddr")).toBe("48.8566,2.3522");
    expect(parsed.searchParams.get("daddr")).toBe("51.5074,-0.1278");
    expect(parsed.origin + parsed.pathname).toBe("https://maps.apple.com/");
  });

  it("multi-point degrades to first→last (saddr/daddr)", () => {
    const url = appleDirectionsUrl([
      { lat: 48.8566, lng: 2.3522 },
      { lat: 45.4642, lng: 9.19 },
      { lat: 41.9028, lng: 12.4964 },
    ]);
    expect(url).not.toBeNull();
    const parsed = new URL(url!);
    expect(parsed.searchParams.get("saddr")).toBe("48.8566,2.3522");
    expect(parsed.searchParams.get("daddr")).toBe("41.9028,12.4964");
    // No waypoints param
    expect(parsed.searchParams.get("waypoints")).toBeNull();
  });

  it("text-only points use address as token", () => {
    const url = appleDirectionsUrl([
      { address: "Paris, France" },
      { address: "London, UK" },
    ]);
    expect(url).not.toBeNull();
    const parsed = new URL(url!);
    expect(parsed.searchParams.get("saddr")).toBe("Paris, France");
    expect(parsed.searchParams.get("daddr")).toBe("London, UK");
  });

  it("falls back to label when no address and no coords", () => {
    const url = appleDirectionsUrl([
      { label: "Eiffel Tower" },
      { label: "Big Ben" },
    ]);
    expect(url).not.toBeNull();
    const parsed = new URL(url!);
    expect(parsed.searchParams.get("saddr")).toBe("Eiffel Tower");
    expect(parsed.searchParams.get("daddr")).toBe("Big Ben");
  });
});

describe("place IDs", () => {
  it("mapsUrl adds query_place_id when a placeId is given", () => {
    const url = mapsUrl({ lat: 35.66, lng: 139.7, label: "Ichiran Shibuya", address: "1-22-7 Jinnan", placeId: "ChIJabc" })!;
    const q = new URL(url).searchParams;
    expect(q.get("query")).toBe("Ichiran Shibuya");
    expect(q.get("query_place_id")).toBe("ChIJabc");
  });

  it("mapsUrl with a placeId falls back to address then coordinates for the required query", () => {
    expect(new URL(mapsUrl({ address: "1 Main St", placeId: "p" })!).searchParams.get("query")).toBe("1 Main St");
    expect(new URL(mapsUrl({ lat: 1, lng: 2, placeId: "p" })!).searchParams.get("query")).toBe("1,2");
  });

  it("mapsUrl ignores a placeId when there is nothing to query", () => {
    expect(mapsUrl({ placeId: "p" })).toBeNull();
  });

  it("mapsUrl is unchanged without a placeId", () => {
    expect(mapsUrl({ lat: 1, lng: 2, placeId: null })).toBe("https://www.google.com/maps/search/?api=1&query=1%2C2");
  });

  it("googleDirectionsUrl adds origin/destination/waypoint place ids aligned with their points", () => {
    const url = googleDirectionsUrl([
      { lat: 1, lng: 1, placeId: "A" },
      { lat: 2, lng: 2, placeId: "B" },
      { lat: 3, lng: 3 },
      { lat: 4, lng: 4, placeId: "D" },
    ])!;
    const q = new URL(url).searchParams;
    expect(q.get("origin_place_id")).toBe("A");
    expect(q.get("destination_place_id")).toBe("D");
    expect(q.get("waypoints")).toBe("2,2|3,3");
    expect(q.has("waypoint_place_ids")).toBe(false);
  });

  it("googleDirectionsUrl emits waypoint_place_ids when every waypoint has one", () => {
    const q = new URL(googleDirectionsUrl([
      { lat: 1, lng: 1 }, { lat: 2, lng: 2, placeId: "B" }, { lat: 3, lng: 3, placeId: "C" }, { lat: 4, lng: 4 },
    ])!).searchParams;
    expect(q.get("waypoint_place_ids")).toBe("B|C");
  });

  it("googleDirectionsUrl omits waypoint_place_ids when no waypoint has one", () => {
    const q = new URL(googleDirectionsUrl([{ lat: 1, lng: 1 }, { lat: 2, lng: 2 }, { lat: 3, lng: 3 }])!).searchParams;
    expect(q.has("waypoint_place_ids")).toBe(false);
    expect(q.has("origin_place_id")).toBe(false);
  });
});

describe("directions text rules", () => {
  const a = { lat: 1, lng: 2, address: "1 Rue A", label: "Cafe A", placeId: "pA" };

  it("google, place ID known: address else label, with the place ID", () => {
    const q = new URL(googleDirectionsUrl([a, { lat: 3, lng: 4, address: null, label: "Madeleine", placeId: "pB" }])!).searchParams;
    expect(q.get("origin")).toBe("1 Rue A");
    expect(q.get("origin_place_id")).toBe("pA");
    expect(q.get("destination")).toBe("Madeleine");
    expect(q.get("destination_place_id")).toBe("pB");
  });

  it("google, place ID known, no address or label: coordinates", () => {
    const q = new URL(googleDirectionsUrl([a, { lat: 3, lng: 4, placeId: "pB" }])!).searchParams;
    expect(q.get("destination")).toBe("3,4");
  });

  it("google, no place ID: address, then coordinates, then label", () => {
    const q = new URL(googleDirectionsUrl([
      { lat: 1, lng: 2, address: "1 Rue A", label: "Cafe A" },
      { lat: 1, lng: 2, label: "Cafe A" },
    ])!).searchParams;
    expect(q.get("origin")).toBe("1 Rue A");
    expect(q.get("destination")).toBe("1,2");
    expect(new URL(googleDirectionsUrl([{ label: "X" }, { label: "Cafe A" }])!).searchParams.get("destination")).toBe("Cafe A");
  });

  it("google waypoints, every one has a place ID: names, with waypoint_place_ids in order", () => {
    const q = new URL(googleDirectionsUrl([
      { lat: 0, lng: 0 },
      { lat: 1, lng: 1, address: "1 Rue A", label: "A", placeId: "pA" },
      { lat: 2, lng: 2, label: "B", placeId: "pB" },
      { lat: 3, lng: 3, label: "C", placeId: "pC" },
      { lat: 4, lng: 4 },
    ])!).searchParams;
    expect(q.get("waypoints")).toBe("1 Rue A|B|C");
    expect(q.get("waypoint_place_ids")).toBe("pA|pB|pC");
  });

  it("google waypoints, one lacks a place ID: coordinates first and no waypoint_place_ids", () => {
    const q = new URL(googleDirectionsUrl([
      { lat: 0, lng: 0 },
      { lat: 1, lng: 1, address: "1 Rue A", label: "A", placeId: "pA" },
      { address: "2 Rue B", label: "B" },
      { label: "C" },
      { lat: 4, lng: 4 },
    ])!).searchParams;
    expect(q.get("waypoints")).toBe("1,1|2 Rue B|C");
    expect(q.has("waypoint_place_ids")).toBe(false);
  });

  it("a pipe inside a waypoint is replaced by a space so the waypoints still split", () => {
    const q = new URL(googleDirectionsUrl([
      { lat: 0, lng: 0 },
      { address: "A | B & C", placeId: "pA" },
      { address: "D", placeId: "pD" },
      { lat: 4, lng: 4 },
    ])!).searchParams;
    expect(q.get("waypoints")).toBe("A   B & C|D");
    expect(q.get("waypoints")!.split("|")).toHaveLength(2);
  });

  it("apple: address, then coordinates, then label", () => {
    const q = new URL(appleDirectionsUrl([
      { lat: 1, lng: 2, address: "1 Rue A", label: "Cafe A" },
      { lat: 3, lng: 4, label: "Madeleine" },
    ])!).searchParams;
    expect(q.get("saddr")).toBe("1 Rue A");
    expect(q.get("daddr")).toBe("3,4");
    expect(new URL(appleDirectionsUrl([{ label: "X" }, { label: "Madeleine" }])!).searchParams.get("daddr")).toBe("Madeleine");
  });
});

describe("directionsFromHereUrl", () => {
  it("names the place: address and place ID for Google, address for Apple, no origin", () => {
    const { google, apple } = directionsFromHereUrl(
      { lat: 3, lng: 4, address: "2 Rue B", label: "Le Comptoir", placeId: "pB" },
      "WALK",
    )!;
    const g = new URL(google).searchParams;
    expect(g.get("destination")).toBe("2 Rue B");
    expect(g.get("destination_place_id")).toBe("pB");
    expect(g.get("travelmode")).toBe("walking");
    expect(g.has("origin")).toBe(false);
    const a = new URL(apple).searchParams;
    expect(a.get("daddr")).toBe("2 Rue B");
    expect(a.get("dirflg")).toBe("w");
  });

  it("sends coordinates when that is all there is", () => {
    const { google, apple } = directionsFromHereUrl({ lat: 48.8566, lng: 2.3522 }, "TRANSIT")!;
    expect(google).toBe("https://www.google.com/maps/dir/?api=1&destination=48.8566%2C2.3522&travelmode=transit");
    expect(apple).toBe("https://maps.apple.com/?daddr=48.8566%2C2.3522&dirflg=r");
  });

  it("encodes ampersands and non-ASCII in an address", () => {
    const { google } = directionsFromHereUrl({ address: "Marienplatz 1, 80331 München & Co" }, null)!;
    expect(google).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=Marienplatz+1%2C+80331+M%C3%BCnchen+%26+Co&travelmode=transit",
    );
  });

  it("maps the Local travel mode to a Google travelmode, unset meaning transit", () => {
    const at = { lat: 1, lng: 2 };
    expect(directionsFromHereUrl(at, "DRIVE")!.google).toContain("travelmode=driving");
    expect(directionsFromHereUrl(at, "TRANSIT")!.google).toContain("travelmode=transit");
    expect(directionsFromHereUrl(at, "WALK")!.google).toContain("travelmode=walking");
    expect(directionsFromHereUrl(at, null)!.google).toContain("travelmode=transit");
    expect(directionsFromHereUrl(at, "DRIVE")!.apple).toBe("https://maps.apple.com/?daddr=1%2C2&dirflg=d");
  });

  it("is null when the point has no coordinates, address or label", () => {
    expect(directionsFromHereUrl({}, null)).toBeNull();
  });
});

describe("directionsBackUrl", () => {
  it("names the Accommodation with its place ID", () => {
    const q = new URL(directionsBackUrl({ lat: 1, lng: 2, address: null, name: "Hotel X", placeId: "pH" }, null)!).searchParams;
    expect(q.get("destination")).toBe("Hotel X");
    expect(q.get("destination_place_id")).toBe("pH");
  });

  it("prefers the address when there is no place ID", () => {
    expect(directionsBackUrl({ lat: 41.8977, lng: 12.4731, address: "Corso Vittorio Emanuele II 184, Roma" }, "WALK")).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=Corso+Vittorio+Emanuele+II+184%2C+Roma&travelmode=walking",
    );
  });

  it("is null with nothing to point at, or without an Accommodation", () => {
    expect(directionsBackUrl({ lat: null, lng: null, address: null }, "WALK")).toBeNull();
    expect(directionsBackUrl(null, "WALK")).toBeNull();
  });
});
