import { describe, it, expect } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { Scene } from "@/components/weather/scenes";
import type { SceneKey } from "@/lib/weather/theme";
import { CARD_WIDTHS, canvasUnits, CREDIT_LIFT, sceneClip, sceneFade, STRIP_TOP, sunsetLabel, TEXT_MARGIN, textZones, wordsReach } from "@/lib/weather/scene-math";

const SCENES: SceneKey[] = ["sunny", "partly", "overcast", "fog", "rain", "snow", "storm", "wind", "heat", "night"];
const ANIMATED = ".wx-pan, .wx-bob, .wx-fall, .wx-sway, .wx-turn, .wx-breathe, .wx-splash, .wx-flash, .wx-twinkle";
const DRAWN = "circle, rect, path, polygon, line, ellipse";

function scene(key: SceneKey) {
  cleanup();
  const { container } = render(<Scene scene={key} isDay gustsKph={60} />);
  return container.querySelector<HTMLElement>("[data-scene]")!;
}

// What the browser measured (Chromium and WebKit, the app's fonts, each
// scene's widest words), in scene units: the zones must cover it with room
// for an outline.
const MEASURED = { temp: [34, 100, 261], cond: [107, 148] };
const MEASURED_COND_RIGHT: Partial<Record<SceneKey, number>> = { snow: 381, overcast: 329, rain: 298, fog: 254, partly: 448, heat: 450 };

describe("weather scenes never reach the words", () => {
  it("the text zones cover the measured words with a margin", () => {
    const m = MEASURED;
    for (const key of SCENES) {
      const zones = textZones(key);
      expect(wordsReach(zones, m.temp[0] - 6, m.temp[1] + 6)).toBeGreaterThanOrEqual(key === "heat" || key === "night" ? 0 : m.temp[2] + 6);
      expect(wordsReach(zones, m.cond[0] - 6, m.cond[1] + 6)).toBeGreaterThanOrEqual((MEASURED_COND_RIGHT[key] ?? 0) + 6);
      expect(wordsReach(zones, STRIP_TOP, 236)).toBe(Number.POSITIVE_INFINITY);
    }
    expect(TEXT_MARGIN).toBeGreaterThanOrEqual(6);
  });

  for (const key of SCENES) {
    describe(key, () => {
      it("clips every moving layer to the part of the card the words leave free", () => {
        const root = scene(key);
        expect(root.style.getPropertyValue("--wx-clip")).toBe(sceneClip(key));
        expect(root.style.getPropertyValue("--wx-fade")).toBe(sceneFade(key));
        const clips = [...root.querySelectorAll<HTMLElement>("[data-clip]")];
        for (const clip of clips) expect(clip.getAttribute("style")).toMatch(/clip-path: var\(--wx-clip\);.*mask-image: var\(--wx-fade\)/);
        for (const el of root.querySelectorAll(ANIMATED)) {
          expect(el.closest("[data-clip], [data-box]"), `${el.getAttribute("class")} is neither clipped nor placed`).not.toBeNull();
        }
      });

      it("every drawn piece outside the sky is either clipped or placed", () => {
        const root = scene(key);
        const loose = [...root.querySelectorAll(DRAWN)].filter((el) => !el.closest('[data-layer="sky"]') && !el.closest("[data-clip], [data-box]"));
        expect(loose.map((el) => el.outerHTML.slice(0, 80))).toEqual([]);
      });

      it("every placed piece stays clear of the words and the daylight strip on the narrowest and widest card", () => {
        const root = scene(key);
        const zones = textZones(key);
        const placed = [...root.querySelectorAll<SVGGElement>("[data-box]")].filter((el) => !el.closest("[data-clip]"));
        expect(placed.length).toBeGreaterThan(0);
        for (const cardPx of [CARD_WIDTHS.narrowest, CARD_WIDTHS.widest]) {
          const width = canvasUnits(cardPx);
          for (const el of placed) {
            const anchor = el.closest("svg[data-layer]")!.getAttribute("data-anchor");
            for (const part of el.getAttribute("data-box")!.split(";")) {
              const [x, y, , h] = part.split(" ").map(Number);
              const left = anchor === "right" ? width - 240 + x : x;
              const where = `${el.closest("svg[data-layer]")!.getAttribute("data-layer")} box ${part} at ${cardPx}px`;
              expect(y, where).toBeGreaterThanOrEqual(0);
              expect(y + h, where).toBeLessThanOrEqual(STRIP_TOP);
              expect(left, where).toBeGreaterThanOrEqual(wordsReach(zones, y, y + h));
            }
          }
        }
      });
    });
  }
});

const GROUND = ["far-hills", "near-hill", "far-town", "near-town"];

it("every scene keeps its sky", () => {
  for (const key of SCENES) expect(scene(key).querySelector('[data-layer="sky"]')).not.toBeNull();
});

// P23 (spec 2026-12-04): on the Share page the card's credit line lifts
// the daylight row, so the drawing lifts with it.
describe("the scene clear of the credit line", () => {
  const WIDTHS = [288, 338, 402, 520, 719];

  function lifted(key: SceneKey) {
    cleanup();
    const { container } = render(<Scene scene={key} isDay gustsKph={60} clearOfCredit />);
    return container.querySelector<HTMLElement>("[data-scene]")!;
  }

  it("lifts the whole drawing by CREDIT_LIFT units and keeps the clip of the unlifted drawing", () => {
    for (const key of SCENES) {
      const root = lifted(key);
      const drawing = root.querySelector<HTMLElement>("[data-lift]")!;
      expect(drawing.style.transform).toBe(`translateY(-${((CREDIT_LIFT / 236) * 100).toFixed(2)}%)`);
      expect(drawing.querySelector('[data-layer="sky"]')).toBeNull();
      const bands = [...root.querySelectorAll('[data-layer="sky"] rect')].map((r) => Number(r.getAttribute("y")));
      expect(bands[1]).toBeCloseTo(62 - (CREDIT_LIFT / 236) * 100, 5);
      if (bands.length === 3) expect(bands[2]).toBeCloseTo(((STRIP_TOP - CREDIT_LIFT) / 236) * 100, 5);
      expect(root.style.getPropertyValue("--wx-clip")).toBe(sceneClip(key));
    }
  });

  it("snow: the far hills, which run under the words once lifted, are left out, and the near hill's tail fades at the words", () => {
    const root = lifted("snow");
    expect(root.querySelector('[data-layer="far-hills"]')).toBeNull();
    expect(root.querySelector('[data-clip] [data-layer="near-hill"]')).not.toBeNull();
    const plain = scene("snow");
    expect(plain.querySelector('[data-layer="far-hills"]')).not.toBeNull();
    expect(plain.querySelector('[data-clip] [data-layer="near-hill"]')).toBeNull();
  });

  it("without the prop nothing is lifted", () => {
    for (const key of SCENES) expect(scene(key).querySelector("[data-lift]")).toBeNull();
  });

  for (const key of SCENES) {
    it(`${key}: nothing drawn reaches the sunset time, the words or the card's edges at ${WIDTHS.join(", ")}px`, () => {
      const root = lifted(key);
      const zones = textZones(key, CREDIT_LIFT);
      const placed = [...root.querySelectorAll<SVGGElement>("[data-box]")].filter((el) => !el.closest("[data-clip]"));
      for (const cardPx of WIDTHS) {
        const width = canvasUnits(cardPx);
        const label = sunsetLabel(cardPx);
        expect(STRIP_TOP - CREDIT_LIFT, `moving layers' floor at ${cardPx}px`).toBeLessThanOrEqual(label.top);
        for (const el of placed) {
          const anchor = el.closest("svg[data-layer]")!.getAttribute("data-anchor");
          for (const part of el.getAttribute("data-box")!.split(";")) {
            const [x, y0, w, h] = part.split(" ").map(Number);
            const y = y0 - CREDIT_LIFT;
            const left = anchor === "right" ? width - 240 + x : x;
            const where = `${el.closest("svg[data-layer]")!.getAttribute("data-layer")} box ${part} at ${cardPx}px`;
            expect(y, where).toBeGreaterThanOrEqual(0);
            expect(y + h <= label.top || left >= label.right || left + w <= label.left, `${where} meets the sunset time`).toBe(true);
            expect(left, where).toBeGreaterThanOrEqual(wordsReach(zones, y, y + h));
            if (anchor === "right" && !GROUND.some((g) => where.startsWith(g))) expect(left + w, `${where} runs off the card`).toBeLessThanOrEqual(width + 1);
          }
        }
      }
    });
  }
});
