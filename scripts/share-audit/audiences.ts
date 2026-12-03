export type AudienceId = "family" | "default" | "following" | "bare" | "plans";

export interface Audience {
  id: AudienceId;
  label: string;
  dials: {
    includeAccommodation: boolean;
    includeTransport: boolean;
    includeDailyPlans: boolean;
    includeJournal: boolean;
    showTravellers: boolean;
    includeContacts: boolean;
  };
}

const dials = (a: boolean, t: boolean, d: boolean, j: boolean, s: boolean, c: boolean): Audience["dials"] => ({
  includeAccommodation: a, includeTransport: t, includeDailyPlans: d, includeJournal: j, showTravellers: s, includeContacts: c,
});

export const AUDIENCES: Audience[] = [
  { id: "family", label: "Close family", dials: dials(true, true, true, true, true, true) },
  { id: "default", label: "Default link", dials: dials(true, true, true, false, false, false) },
  { id: "following", label: "Following along", dials: dials(false, false, false, true, true, false) },
  { id: "bare", label: "Bare", dials: dials(false, false, false, false, false, false) },
  { id: "plans", label: "Plans without logistics", dials: dials(false, false, true, true, true, false) },
];
