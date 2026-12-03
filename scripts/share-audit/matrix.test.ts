import { describe, expect, it } from "vitest";
import { AUDIENCES } from "./audiences";
import { buildMatrix, EXTRA_DEVICES, MOMENT_IDS, runShots, type Shot } from "./matrix";

describe("buildMatrix", () => {
  const shots = buildMatrix();
  const of = (set: Shot["set"]) => shots.filter((s) => s.set === set);

  it("has 160 shots: 140 main, 12 extra, 8 journey", () => {
    expect(shots).toHaveLength(160);
    expect(of("main")).toHaveLength(140);
    expect(of("extra")).toHaveLength(12);
    expect(of("journey")).toHaveLength(8);
  });

  it("gives every shot a unique id", () => {
    expect(new Set(shots.map((s) => s.id)).size).toBe(shots.length);
  });

  it("builds ids as trip.audience.moment.device.theme, with .journey on the journey page", () => {
    for (const s of shots) {
      const id = `${s.trip}.${s.audience}.${s.moment}.${s.device}.${s.theme}`;
      expect(s.id).toBe(s.page === "journey" ? `${id}.journey` : id);
    }
  });

  it("puts every main trip × audience × moment on exactly the phone and the 1440 desktop, light", () => {
    for (const trip of ["real", "photos"] as const) {
      for (const a of AUDIENCES) {
        for (const moment of MOMENT_IDS) {
          const hits = of("main").filter((s) => s.trip === trip && s.audience === a.id && s.moment === moment);
          expect(hits.map((s) => s.device).sort()).toEqual(["1440", "iphone17-browser"]);
          expect(hits.every((s) => s.theme === "light" && s.page === "share")).toBe(true);
        }
      }
    }
  });

  it("takes every extra on the photos trip, Close family, before / stop / after", () => {
    for (const s of of("extra")) {
      expect(s.trip).toBe("photos");
      expect(s.audience).toBe("family");
      expect(["before", "stop", "after"]).toContain(s.moment);
    }
    const combos = of("extra").map((s) => `${s.device}.${s.theme}`);
    expect(new Set(combos)).toEqual(new Set(["iphone-se.light", "768.light", "iphone17-browser.dark", "1440.dark"]));
  });

  it("takes the journey page on both trips, Close family, at stop and after", () => {
    for (const s of of("journey")) {
      expect(s.page).toBe("journey");
      expect(s.audience).toBe("family");
      expect(["stop", "after"]).toContain(s.moment);
      expect(["iphone17-browser", "1440"]).toContain(s.device);
      expect(s.theme).toBe("light");
    }
    expect(new Set(of("journey").map((s) => s.trip))).toEqual(new Set(["real", "photos"]));
  });

  it("adds an iPhone SE WebKit phone and the 768 desktop as extra devices", () => {
    const se = EXTRA_DEVICES.find((d) => d.id === "iphone-se")!;
    expect(se).toMatchObject({ kind: "phone", engine: "webkit", width: 375, height: 667, isMobile: true });
    expect(EXTRA_DEVICES.map((d) => d.id)).toEqual(["iphone-se", "768"]);
  });
});

describe("runShots", () => {
  const shots = buildMatrix().slice(0, 3);

  it("turns a throwing shot into a gap, keeps the rest and exits 1", async () => {
    const bad = shots[1].id;
    const out = await runShots(shots, async (s) => {
      if (s.id === bad) throw new Error("page never loaded");
      return { pill: "Before" };
    });
    expect(out.gaps).toEqual([{ id: bad, error: "page never loaded" }]);
    expect(out.shots.map((s) => s.id)).toEqual([shots[0].id, shots[2].id]);
    expect(out.shots[0]).toMatchObject({ ...shots[0], pill: "Before" });
    expect(out.exitCode).toBe(1);
  });

  it("exits 0 when nothing throws", async () => {
    const out = await runShots(shots, async () => ({ pill: null }));
    expect(out.gaps).toEqual([]);
    expect(out.shots).toHaveLength(3);
    expect(out.exitCode).toBe(0);
  });
});
