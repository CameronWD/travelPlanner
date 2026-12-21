import type { SceneKey } from "@/lib/weather/theme";

const CALM_KPH = 15;
const FULL_LEAN_KPH = 60;
const MAX_LEAN_DEG = 30;

export function rainAngleDeg(gustsKph: number | null): number {
  if (gustsKph == null || gustsKph < CALM_KPH) return 0;
  return Math.min(MAX_LEAN_DEG, ((gustsKph - CALM_KPH) / (FULL_LEAN_KPH - CALM_KPH)) * MAX_LEAN_DEG);
}

export function sunArcPosition(sunrise: Date, sunset: Date, now: Date): number | null {
  const t = (now.getTime() - sunrise.getTime()) / (sunset.getTime() - sunrise.getTime());
  return t < 0 || t > 1 ? null : t;
}

// Sunrise, sunset and "now" all arrive as the place's wall-clock "HH:MM".
// Pinning them to one UTC day keeps their differences independent of the
// server's own zone.
export function clockTime(hm: string): Date {
  const [h, m] = hm.split(":").map(Number);
  return new Date(Date.UTC(1970, 0, 1, h, m));
}

// A scene is drawn on the card's padding box: the 140px card less its 2px
// borders. One scene unit is that height over 236.
export const SCENE_H = 236;
const CANVAS_PX = 136;

// The widest weather card the Day view renders: at 1023px, the last width
// before the two-column layout, the card spans the trip content: 1023px less
// the 96px Dock less 2 x 32px content padding = 863px. The narrowest: a 320px
// phone, 288px.
export const CARD_WIDTHS = { narrowest: 288, widest: 863 };
export const canvasUnits = (cardPx: number) => ((cardPx - 4) * SCENE_H) / CANVAS_PX;
export const SCATTER_W = Math.ceil(canvasUnits(CARD_WIDTHS.widest) / 20) * 20 + 40;

// The daylight row sits on a plain strip from here down: nothing is drawn in
// it. Today's sun marker rides above the arc to about 168.
export const STRIP_TOP = 166;

// The Share page's compact card also shows the Open-Meteo credit, a 14px row
// (4px gap, 10px line) under the daylight row. That pushes the daylight row up
// by up to 14px, so the drawing over it lifts that far, rounded up to units.
const CREDIT_ROW_PX = 14;
const UNITS_PER_COMPACT_PX = SCENE_H / CANVAS_PX;
export const CREDIT_LIFT = Math.ceil(CREDIT_ROW_PX * UNITS_PER_COMPACT_PX);

// The sunset time's box in that card, from the compact card's CSS rather than a
// browser: 16px from the right padding edge, about 48px wide at 11px bold, its
// 11px line over the 2px gap and 11px day length above the 14px bottom padding,
// from as high as the credit can lift it to where it sits unlifted.
export function sunsetLabel(cardPx: number) {
  const right = cardPx - 4 - 16;
  const bottom = CANVAS_PX - 14 - 11 - 2;
  return {
    left: (right - 48) * UNITS_PER_COMPACT_PX,
    right: right * UNITS_PER_COMPACT_PX,
    top: (bottom - 11 - CREDIT_ROW_PX) * UNITS_PER_COMPACT_PX,
    bottom: bottom * UNITS_PER_COMPACT_PX,
  };
}

// Where the card's words sit, in scene units from the canvas's top-left,
// measured in Chromium and WebKit with the app's fonts and each scene's
// widest words: -28° / -30°, and the longest condition and chip the scene
// can show. TEXT_MARGIN keeps outlines and shadows off them.
export const TEXT_MARGIN = 8;
interface Rows { temp: [top: number, bottom: number]; cond: [top: number, bottom: number] }
const TEXT_ROWS: Rows = { temp: [34, 100], cond: [107, 148] };
type Rights = Record<SceneKey, [temp: number, cond: number]>;
const TEXT_RIGHT: Rights = {
  sunny: [261, 354], partly: [261, 448], overcast: [261, 329], fog: [261, 254], rain: [261, 298],
  snow: [261, 381], storm: [261, 306], wind: [261, 297], heat: [228, 450], night: [247, 355],
};

export interface Zone { top: number; bottom: number; right: number }
const FULL = Number.POSITIVE_INFINITY;

export function textZones(scene: SceneKey, lift = 0): Zone[] {
  const [tempRight, condRight] = TEXT_RIGHT[scene];
  const m = TEXT_MARGIN;
  return [
    { top: TEXT_ROWS.temp[0] - m, bottom: TEXT_ROWS.temp[1] + m, right: tempRight + m },
    { top: TEXT_ROWS.cond[0] - m, bottom: TEXT_ROWS.cond[1] + m, right: condRight + m },
    { top: STRIP_TOP - lift, bottom: SCENE_H, right: FULL },
  ];
}

// How far from the left the words reach anywhere between y0 and y1.
export function wordsReach(zones: Zone[], y0: number, y1: number): number {
  return Math.max(0, ...zones.filter((z) => z.top < y1 && z.bottom > y0).map((z) => z.right));
}

// The part of the card where moving pieces may show: one block to the right of
// the widest words, from the card's top to the daylight strip. A single edge,
// so no open band is left above or below the text.
export function sceneClip(scene: SceneKey): string {
  const y = (units: number) => `${((units / SCENE_H) * 100).toFixed(2)}%`;
  const x = clipLeftPx(scene, 0);
  return `polygon(100% ${y(0)}, 100% ${y(STRIP_TOP)}, ${x} ${y(STRIP_TOP)}, ${x} ${y(0)})`;
}

// Moving pieces fade in over this many units right of the clip's edge, so a
// cloud drifting towards the words thins out instead of being sliced.
const FADE_UNITS = 20;

export function sceneFade(scene: SceneKey): string {
  return `linear-gradient(to right, transparent ${clipLeftPx(scene, 0)}, #000 ${clipLeftPx(scene, FADE_UNITS)})`;
}

function clipLeftPx(scene: SceneKey, plusUnits: number): string {
  const left = Math.max(...textZones(scene).filter((z) => z.right !== FULL).map((z) => z.right));
  return `${((left + plusUnits) * (CANVAS_PX / SCENE_H)).toFixed(1)}px`;
}
