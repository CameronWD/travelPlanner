import { profileFor, type DeviceProfile } from "../layout-audit/config";
import type { AutoFinding } from "../layout-audit/checks";
import type { ResizeRouteResult } from "../layout-audit/resize";
import { AUDIENCES, type AudienceId } from "./audiences";
import type { MomentId } from "./moments";

export interface Shot {
  id: string;
  trip: "real" | "photos";
  audience: AudienceId;
  moment: MomentId;
  device: string;
  theme: "light" | "dark";
  page: "share" | "journey";
  set: "main" | "extra" | "journey";
}

export interface ShotResult {
  files: string[];
  fold: string;
  pill: string | null;
  findings: AutoFinding[];
  note?: string;
}

export interface RunFile {
  shots: (Shot & ShotResult)[];
  gaps: { id: string; error: string }[];
  resize: ResizeRouteResult[];
  moments: { id: MomentId; label: string; at: string; upTo: string; journalEntries: number | null; pill: string | null }[];
}

export const MOMENT_IDS: MomentId[] = ["before", "first-leg", "stop", "changeover", "transit", "last-leg", "after"];

export const EXTRA_DEVICES: DeviceProfile[] = [
  { ...profileFor("iphone17-browser"), id: "iphone-se", width: 375, height: 667 },
  profileFor("768"),
];

export function deviceFor(id: string): DeviceProfile {
  return EXTRA_DEVICES.find((d) => d.id === id) ?? profileFor(id);
}

const TRIPS = ["real", "photos"] as const;

function shot(s: Omit<Shot, "id">): Shot {
  const id = `${s.trip}.${s.audience}.${s.moment}.${s.device}.${s.theme}${s.page === "journey" ? ".journey" : ""}`;
  return { id, ...s };
}

export function buildMatrix(): Shot[] {
  const out: Shot[] = [];
  for (const moment of MOMENT_IDS) {
    for (const trip of TRIPS) {
      for (const a of AUDIENCES) {
        for (const device of ["iphone17-browser", "1440"]) {
          out.push(shot({ trip, audience: a.id, moment, device, theme: "light", page: "share", set: "main" }));
        }
      }
    }
    if (moment === "before" || moment === "stop" || moment === "after") {
      for (const [device, theme] of [["iphone-se", "light"], ["768", "light"], ["iphone17-browser", "dark"], ["1440", "dark"]] as const) {
        out.push(shot({ trip: "photos", audience: "family", moment, device, theme, page: "share", set: "extra" }));
      }
    }
    if (moment === "stop" || moment === "after") {
      for (const trip of TRIPS) {
        for (const device of ["iphone17-browser", "1440"]) {
          out.push(shot({ trip, audience: "family", moment, device, theme: "light", page: "journey", set: "journey" }));
        }
      }
    }
  }
  return out;
}

const errorText = (err: unknown) =>
  (err instanceof Error ? err.message : String(err)).split("\nCall log:")[0].replace(/\s+/g, " ").trim().slice(0, 500);

export async function runShots<R extends object>(
  shots: Shot[],
  shoot: (shot: Shot) => Promise<R>,
): Promise<{ shots: (Shot & R)[]; gaps: { id: string; error: string }[]; exitCode: 0 | 1 }> {
  const done: (Shot & R)[] = [];
  const gaps: { id: string; error: string }[] = [];
  for (const s of shots) {
    try {
      done.push({ ...s, ...(await shoot(s)) });
    } catch (err) {
      gaps.push({ id: s.id, error: errorText(err) });
    }
  }
  return { shots: done, gaps, exitCode: gaps.length > 0 ? 1 : 0 };
}
