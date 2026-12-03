import { describe, expect, it } from "vitest";
import { stopHex } from "@/lib/stop-colours";
import { staticMapUrl, type StaticMapProgress, type StaticMapStop } from "./static-map";

const base = { key: "K", mapId: "M", width: 600, height: 300, home: null, showReturn: false };
const stop = (n: number, lat: number | null = n, lng: number | null = n): StaticMapStop => ({
  id: `s${n}`,
  lat,
  lng,
  sortOrder: n - 1,
});
const params = (url: string, name: string) =>
  new URL(url).searchParams.getAll(name);
const hex = (n: number) => `0x${stopHex(n - 1, false).replace("#", "")}`;

describe("staticMapUrl", () => {
  it("is null with no located Stops", () => {
    expect(staticMapUrl({ ...base, stops: [] })).toBeNull();
    expect(staticMapUrl({ ...base, stops: [stop(1, null, null)] })).toBeNull();
  });

  it("pins three Stops with numbered labels and one path through all of them", () => {
    const url = staticMapUrl({ ...base, stops: [stop(1), stop(2), stop(3)] })!;
    expect(url.startsWith("https://maps.googleapis.com/maps/api/staticmap?")).toBe(true);
    expect(params(url, "size")).toEqual(["600x300"]);
    expect(params(url, "scale")).toEqual(["2"]);
    expect(params(url, "map_id")).toEqual(["M"]);
    expect(params(url, "key")).toEqual(["K"]);
    expect(params(url, "markers")).toEqual([
      `color:${hex(1)}|label:1|1,1`,
      `color:${hex(2)}|label:2|2,2`,
      `color:${hex(3)}|label:3|3,3`,
    ]);
    expect(params(url, "path")).toEqual(["color:0x1D1D1BFF|weight:3|1,1|2,2|3,3"]);
  });

  it("skips unlocated Stops and numbers the located ones", () => {
    const url = staticMapUrl({ ...base, stops: [stop(1), stop(2, null, null), stop(3)] })!;
    expect(params(url, "markers")).toEqual([
      `color:${hex(1)}|label:1|1,1`,
      `color:${hex(3)}|label:2|3,3`,
    ]);
    expect(params(url, "path")).toEqual(["color:0x1D1D1BFF|weight:3|1,1|3,3"]);
  });

  it("uses an encoded path for a leg that has one", () => {
    const url = staticMapUrl({
      ...base,
      stops: [stop(1), stop(2), stop(3)],
      legPaths: { "s1>s2": "abc|?_" },
    })!;
    expect(params(url, "path")).toEqual([
      "color:0x1D1D1BFF|weight:3|enc:abc|?_",
      "color:0x1D1D1BFF|weight:3|2,2|3,3",
    ]);
  });

  it("labels only the first nine Stops but pins every one", () => {
    const stops = Array.from({ length: 12 }, (_, i) => stop(i + 1));
    const markers = params(staticMapUrl({ ...base, stops })!, "markers");
    expect(markers).toHaveLength(12);
    expect(markers.filter((m) => m.includes("label:"))).toHaveLength(9);
    expect(markers[9]).toBe(`color:${hex(10)}|10,10`);
  });

  it("labels a Stop with its own number when given, and not above nine", () => {
    const stops = [{ ...stop(1), number: 4 }, { ...stop(2), number: 12 }, stop(3)];
    const markers = params(staticMapUrl({ ...base, stops })!, "markers");
    expect(markers[0]).toBe(`color:${hex(1)}|label:4|1,1`);
    expect(markers[1]).toBe(`color:${hex(2)}|2,2`);
    expect(markers[2]).toBe(`color:${hex(3)}|label:3|3,3`);
  });

  it("drops encoded paths, then keeps every marker, when the URL is too long", () => {
    const stops = Array.from({ length: 12 }, (_, i) => stop(i + 1));
    const legPaths: Record<string, string> = {};
    for (let i = 1; i < 12; i++) legPaths[`s${i}>s${i + 1}`] = "a".repeat(900);
    const url = staticMapUrl({ ...base, stops, legPaths })!;
    expect(url.length).toBeLessThanOrEqual(8192);
    expect(url).not.toContain("enc");
    expect(params(url, "markers")).toHaveLength(12);
  });

  it("draws no Home marker or legs when two or more Stops are located", () => {
    const url = staticMapUrl({ ...base, showReturn: true, home: { lat: 9, lng: 9 }, stops: [stop(1), stop(2)] })!;
    expect(params(url, "markers")).toHaveLength(2);
    expect(params(url, "markers").join()).not.toContain("label:H");
    expect(params(url, "path")).toEqual(["color:0x1D1D1BFF|weight:3|1,1|2,2"]);
  });

  it("draws Home and the outbound leg when fewer than two Stops are located", () => {
    const url = staticMapUrl({ ...base, home: { lat: 9, lng: 9 }, stops: [stop(1), stop(2, null, null)] })!;
    expect(params(url, "markers")).toContain("color:0x1D1D1B|label:H|9,9");
    expect(params(url, "path")).toEqual(["color:0x1D1D1BFF|weight:3|9,9|1,1"]);
  });

  it("adds the return leg only when showReturn is set", () => {
    const url = staticMapUrl({ ...base, showReturn: true, home: { lat: 9, lng: 9 }, stops: [stop(1)] })!;
    expect(params(url, "path")).toEqual(["color:0x1D1D1BFF|weight:3|9,9|1,1|9,9"]);
  });

  it("falls back to no Home when the single-Stop URL is still too long", () => {
    const url = staticMapUrl({ ...base, home: { lat: 9, lng: 9 }, mapId: "m".repeat(9000), stops: [stop(1)] })!;
    expect(params(url, "markers")).toEqual([`color:${hex(1)}|label:1|1,1`]);
    expect(params(url, "path")).toEqual([]);
  });

  it("rounds coordinates to six decimal places", () => {
    const url = staticMapUrl({ ...base, stops: [stop(1, 48.123456789, -0.1000004), stop(2, 10, 20.5)] })!;
    expect(params(url, "markers")[0]).toBe(`color:${hex(1)}|label:1|48.123457,-0.1`);
    expect(params(url, "path")).toEqual(["color:0x1D1D1BFF|weight:3|48.123457,-0.1|10,20.5"]);
  });

  it("keeps the single-Stop Home when dropping encoded paths is enough", () => {
    const url = staticMapUrl({
      ...base,
      home: { lat: 9, lng: 9 },
      stops: [stop(1)],
      legPaths: { "s0>s1": "a".repeat(9000) },
    })!;
    expect(url.length).toBeLessThanOrEqual(8192);
    expect(params(url, "markers")).toHaveLength(2);
  });

  it("keeps the pins inside a margin by asking Google to show the grown bounding box", () => {
    const stops = [stop(1, 40, -9), stop(2, 42, 2)];
    const url = staticMapUrl({ ...base, stops, margin: 0.1 })!;
    expect(params(url, "visible")).toEqual(["39.8,-10.1|42.2,3.1"]);
    expect(staticMapUrl({ ...base, stops, margin: undefined })).toBe(staticMapUrl({ ...base, stops }));
    expect(params(staticMapUrl({ ...base, stops })!, "visible")).toEqual([]);
  });

  it("clamps the grown box's latitude to 85 either side", () => {
    const url = staticMapUrl({ ...base, stops: [stop(1, -80, 0), stop(2, 80, 10)], margin: 0.1 })!;
    expect(params(url, "visible")).toEqual(["-85,-1|85,11"]);
  });

  it("clamps the grown box's longitude to 180 either side", () => {
    const url = staticMapUrl({ ...base, stops: [stop(1, 0, 151), stop(2, 10, 178.4)], margin: 0.12 })!;
    expect(params(url, "visible")[0].endsWith(",180")).toBe(true);
  });

  it("adds no visible box when the pins straddle the antimeridian", () => {
    const stops = [stop(1, 0, 178), stop(2, 10, -172)];
    const url = staticMapUrl({ ...base, stops, margin: 0.12 })!;
    expect(params(url, "visible")).toEqual([]);
    expect(url).toBe(staticMapUrl({ ...base, stops })!);
  });

  describe("progress", () => {
    const abc: StaticMapStop[] = [1, 2, 3].map((n) => ({ id: "abc"[n - 1], lat: 10 + n, lng: 20 + n * 1.5, sortOrder: n - 1 }));
    const withProgress = (progress: StaticMapProgress, extra = {}) =>
      staticMapUrl({ ...base, stops: abc, progress, ...extra })!;

    it("without progress is byte-for-byte the current URL", () => {
      expect(staticMapUrl({ ...base, stops: abc, legPaths: { "b>c": "_p~iF~ps|U" } })).toBe(
        "https://maps.googleapis.com/maps/api/staticmap?size=600x300&scale=2&map_id=M&markers=color%3A0x8AD6F5%7Clabel%3A1%7C11%2C21.5&markers=color%3A0xFFD166%7Clabel%3A2%7C12%2C23&markers=color%3A0xA6D96A%7Clabel%3A3%7C13%2C24.5&path=color%3A0x1D1D1BFF%7Cweight%3A3%7C11%2C21.5%7C12%2C23&path=color%3A0x1D1D1BFF%7Cweight%3A3%7Cenc%3A_p~iF~ps%7CU&key=K",
      );
      expect(staticMapUrl({ ...base, stops: [abc[0]], home: { lat: 1, lng: 2 }, showReturn: true })).toBe(
        "https://maps.googleapis.com/maps/api/staticmap?size=600x300&scale=2&map_id=M&markers=color%3A0x8AD6F5%7Clabel%3A1%7C11%2C21.5&markers=color%3A0x1D1D1B%7Clabel%3AH%7C1%2C2&path=color%3A0x1D1D1BFF%7Cweight%3A3%7C1%2C2%7C11%2C21.5%7C1%2C2&key=K",
      );
    });

    it("in a Stop: travelled legs solid, legs ahead faint, only the current pin full size", () => {
      const url = withProgress({ travelled: 1, hereId: "b", moving: null });
      expect(params(url, "path")).toEqual([
        "color:0x1D1D1BFF|weight:3|11,21.5|12,23",
        "color:0x1D1D1B55|weight:3|12,23|13,24.5",
      ]);
      const markers = params(url, "markers");
      expect(markers[0]).toContain("size:mid");
      expect(markers[1]).not.toContain("size:mid");
      expect(markers[2]).toContain("size:mid");
    });

    it("smallPins makes every other pin small and leaves the current pin full size", () => {
      const url = withProgress({ travelled: 1, hereId: "b", moving: null }, { smallPins: true });
      const markers = params(url, "markers");
      expect(markers[0]).toContain("size:small");
      expect(markers[1]).not.toContain("size:");
      expect(markers[2]).toContain("size:small");
    });

    it("smallPins changes nothing without a current pin", () => {
      const progress = { travelled: 2, hereId: null, moving: null };
      expect(withProgress(progress, { smallPins: true })).toBe(withProgress(progress));
      expect(staticMapUrl({ ...base, stops: abc, smallPins: true })).toBe(staticMapUrl({ ...base, stops: abc }));
    });

    it("the existing call shape still gives size:mid", () => {
      const url = withProgress({ travelled: 1, hereId: "b", moving: null });
      expect(params(url, "markers")[0]).toContain("size:mid");
      expect(url).not.toContain("size%3Asmall");
    });

    it("on a leg: the moving leg is heavy and both its ends are full size", () => {
      const url = withProgress({ travelled: 1, hereId: null, moving: { fromId: "b", toId: "c" } });
      expect(params(url, "path")).toEqual([
        "color:0x1D1D1BFF|weight:3|11,21.5|12,23",
        "color:0x1D1D1BFF|weight:6|12,23|13,24.5",
      ]);
      const markers = params(url, "markers");
      expect(markers[0]).toContain("size:mid");
      expect(markers[1]).not.toContain("size:mid");
      expect(markers[2]).not.toContain("size:mid");
    });

    it("after the trip: every leg solid and no marker changes size", () => {
      const url = withProgress({ travelled: 2, hereId: null, moving: null });
      expect(params(url, "path")).toEqual([
        "color:0x1D1D1BFF|weight:3|11,21.5|12,23",
        "color:0x1D1D1BFF|weight:3|12,23|13,24.5",
      ]);
      expect(params(url, "markers").some((m) => m.includes("size:mid"))).toBe(false);
    });

    it("keeps the encoded body of a leg with the leg's style", () => {
      const url = withProgress({ travelled: 1, hereId: "b", moving: null }, { legPaths: { "b>c": "_p~iF~ps|U" } });
      expect(params(url, "path")).toContain("color:0x1D1D1B55|weight:3|enc:_p~iF~ps|U");
    });

    it("draws a Home leg as travelled when there is one located Stop", () => {
      const url = staticMapUrl({
        ...base, stops: [abc[0]], home: { lat: 1, lng: 2 }, showReturn: true,
        progress: { travelled: 0, hereId: "a", moving: null },
      })!;
      expect(params(url, "path")).toEqual([
        "color:0x1D1D1BFF|weight:3|1,2|11,21.5",
        "color:0x1D1D1BFF|weight:3|11,21.5|1,2",
      ]);
    });

    it("stays under the cap for a 12-Stop trip with long encoded legs", () => {
      const stops: StaticMapStop[] = Array.from({ length: 12 }, (_, i) => ({
        id: `s${i}`, lat: 40 + i * 0.123456, lng: 2 + i * 0.654321, sortOrder: i,
      }));
      const legPaths: Record<string, string> = {};
      for (let i = 1; i < 12; i++) legPaths[`s${i - 1}>s${i}`] = "a".repeat(900);
      const url = staticMapUrl({
        ...base, stops, legPaths, progress: { travelled: 5, hereId: "s5", moving: null },
      })!;
      expect(url.length).toBeLessThanOrEqual(8192);
      expect(params(url, "path")).toHaveLength(11);
      expect(params(url, "path").every((p) => !p.includes("enc:"))).toBe(true);
    });
  });
});
