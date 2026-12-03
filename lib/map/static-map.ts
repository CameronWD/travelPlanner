import { stopHex } from "@/lib/stop-colours";

export type StaticMapStop = { id: string; lat: number | null; lng: number | null; sortOrder: number; number?: number };
export interface StaticMapProgress {
  travelled: number;
  hereId: string | null;
  moving: { fromId: string | null; toId: string | null } | null;
}
export type StaticMapInput = {
  key: string;
  mapId: string;
  width: number;
  height: number;
  stops: StaticMapStop[];
  home: { lat: number; lng: number } | null;
  showReturn: boolean;
  legPaths?: Record<string, string>;
  progress?: StaticMapProgress;
  margin?: number;
  smallPins?: boolean;
};

const BASE = "https://maps.googleapis.com/maps/api/staticmap";
const MAX_URL = 8192;
const INK = "0x1D1D1B";
const LINE = `color:${INK}FF|weight:3`;
const AHEAD = `color:${INK}55|weight:3`;
const MOVING = `color:${INK}FF|weight:6`;

type Point = { lat: number; lng: number };
type Located = { id: string; lat: number; lng: number; sortOrder: number; number?: number };

const round6 = (n: number) => String(Math.round(n * 1e6) / 1e6);
const pt = (p: Point) => `${round6(p.lat)},${round6(p.lng)}`;
const param = (name: string, value: string) => `${name}=${encodeURIComponent(value)}`;
const clampLat = (lat: number) => Math.max(-85, Math.min(85, lat));
const clampLng = (lng: number) => Math.max(-180, Math.min(180, lng));

function visible(located: Located[], margin: number): string[] {
  const lats = located.map((s) => s.lat);
  const lngs = located.map((s) => s.lng);
  const [south, north, west, east] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
  if (east - west > 180) return [];
  const dLat = (north - south) * margin;
  const dLng = (east - west) * margin;
  return [
    param(
      "visible",
      `${pt({ lat: clampLat(south - dLat), lng: clampLng(west - dLng) })}|${pt({ lat: clampLat(north + dLat), lng: clampLng(east + dLng) })}`,
    ),
  ];
}

function paths(
  located: Located[],
  home: Point | null,
  showReturn: boolean,
  legPaths: Record<string, string> | undefined,
  progress: StaticMapProgress | undefined,
): string[] {
  if (progress) return progressPaths(located, home, showReturn, legPaths, progress);
  const out: string[] = [];
  let run: Point[] = [];
  const flush = () => {
    if (run.length > 1) out.push(`${LINE}|${run.map(pt).join("|")}`);
    run = [];
  };
  const straight = (from: Point, to: Point) => {
    if (run.length === 0) run.push(from);
    run.push(to);
  };
  if (home) straight(home, located[0]);
  for (let i = 1; i < located.length; i++) {
    const enc = legPaths?.[`${located[i - 1].id}>${located[i].id}`];
    if (enc) {
      flush();
      out.push(`${LINE}|enc:${enc}`);
    } else {
      straight(located[i - 1], located[i]);
    }
  }
  if (home && showReturn) straight(located[located.length - 1], home);
  flush();
  return out;
}

function progressPaths(
  located: Located[],
  home: Point | null,
  showReturn: boolean,
  legPaths: Record<string, string> | undefined,
  progress: StaticMapProgress,
): string[] {
  const out: string[] = [];
  if (home) out.push(`${LINE}|${pt(home)}|${pt(located[0])}`);
  for (let i = 1; i < located.length; i++) {
    const from = located[i - 1];
    const to = located[i];
    const moving = progress.moving?.fromId === from.id && progress.moving.toId === to.id;
    const style = moving ? MOVING : i - 1 < progress.travelled ? LINE : AHEAD;
    const enc = legPaths?.[`${from.id}>${to.id}`];
    out.push(`${style}|${enc ? `enc:${enc}` : `${pt(from)}|${pt(to)}`}`);
  }
  if (home && showReturn) out.push(`${LINE}|${pt(located[located.length - 1])}|${pt(home)}`);
  return out;
}

export function staticMapUrl(input: StaticMapInput): string | null {
  const located = input.stops.filter(
    (s): s is Located => s.lat !== null && s.lng !== null,
  );
  if (located.length === 0) return null;

  const { progress } = input;
  const emphasised = progress && (progress.hereId || progress.moving)
    ? new Set([progress.hereId, progress.moving?.fromId, progress.moving?.toId].filter((id): id is string => !!id))
    : null;
  const markers = located.map((s, i) => {
    const n = s.number ?? i + 1;
    const label = n <= 9 ? `|label:${n}` : "";
    const size = emphasised && !emphasised.has(s.id) ? (input.smallPins ? "size:small|" : "size:mid|") : "";
    return param("markers", `${size}color:0x${stopHex(s.sortOrder, false).replace("#", "")}${label}|${pt(s)}`);
  });

  const build = (withHome: boolean, withEnc: boolean) => {
    const home = withHome && located.length < 2 ? input.home : null;
    const parts = [
      `size=${input.width}x${input.height}`,
      "scale=2",
      param("map_id", input.mapId),
      ...markers,
      ...(input.margin === undefined ? [] : visible(located, input.margin)),
      ...(home ? [param("markers", `color:${INK}|label:H|${pt(home)}`)] : []),
      ...paths(located, home, input.showReturn, withEnc ? input.legPaths : undefined, progress).map((p) => param("path", p)),
      param("key", input.key),
    ];
    return `${BASE}?${parts.join("&")}`;
  };

  for (const [withHome, withEnc] of [[true, true], [true, false], [false, false]] as const) {
    const url = build(withHome, withEnc);
    if (url.length <= MAX_URL) return url;
  }
  return build(false, false);
}
