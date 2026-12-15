import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import PrivacyPage from "./page";

/**
 * Public and unauthenticated — no session, no (app) layout, no mocking of
 * auth() required. This is exactly the surface the OAuth consent screen
 * links to, and exactly who reads it: someone who cannot sign in.
 */
describe("PrivacyPage", () => {
  it("renders the privacy page without a session", async () => {
    render(await PrivacyPage());
    expect(
      screen.getByRole("heading", { name: /privacy/i }),
    ).toBeInTheDocument();
  });

  it("uses the Playground legal layout", async () => {
    const { container } = render(await PrivacyPage());
    expect(container.querySelector("[data-legal-page]")).not.toBeNull();
    // Exact name, not a /teepee/i substring match: the "On this page" contents
    // column now also links a section titled "What Teepee collects", which
    // would otherwise make this query ambiguous.
    expect(
      screen.getByRole("link", { name: "Teepee home" }),
    ).toHaveAttribute("href", "/");
  });

  it("names the third parties data is shared with", async () => {
    render(await PrivacyPage());
    expect(screen.getAllByText(/Google/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Cloudflare R2/)).toBeInTheDocument();
    expect(screen.getAllByText(/Vercel/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Neon/)).toBeInTheDocument();
    expect(screen.getByText(/Google Places and Geocoding/)).toBeInTheDocument();
    expect(screen.getByText("Google Maps")).toBeInTheDocument();
    expect(screen.getAllByText(/Resend/).length).toBeGreaterThan(0);
  });

  it("names every surface that loads Google Maps", async () => {
    render(await PrivacyPage());
    const item = screen.getByText("Google Maps").closest("li")!.textContent!.replace(/\s+/g, " ");
    for (const surface of [
      "the Trip",
      "the Summary",
      "the Share page",
      "without an account",
      "Home",
      "route tile",
      "Your travels",
      "the Globe",
      "the Day map",
      "the Wishlist",
    ]) {
      expect(item).toContain(surface);
    }
  });

  it("says what the place lookup does", async () => {
    render(await PrivacyPage());
    const item = screen.getByText("Google Places and Geocoding").closest("li")!.textContent!.replace(/\s+/g, " ");
    expect(item).toContain("turn place names and addresses you type into places on the map");
    expect(item).toContain("fill a venue\u2019s opening hours and website when you pick it");
  });

  it("discloses access requests from people who never get an account", async () => {
    render(await PrivacyPage());
    expect(
      screen.getByText(/even if you are never granted an account/i),
    ).toBeInTheDocument();
  });

  it("discloses error reports, including from the browser", async () => {
    render(await PrivacyPage());
    expect(screen.getByText(/Error reports\./)).toBeInTheDocument();
  });

  it("does not promise self-serve export", async () => {
    render(await PrivacyPage());
    expect(
      screen.queryByText(/download your data|export your data/i),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(/Ask me and I’ll send you a copy/i),
    ).toBeInTheDocument();
  });

  // Fix round 1, C1: dismiss is terminal (server/actions/access-requests.ts
  // lists on resolvedAt: null; lib/access-requests.ts's repeat-attempt path
  // never clears resolvedAt or re-notifies) — the page must not promise a
  // route back that does not exist.
  it("does not claim a dismissed access request comes back on a retry", async () => {
    render(await PrivacyPage());
    expect(
      screen.queryByText(/puts it back in front of the admin/i),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/closed for\s*good/i)).toBeInTheDocument();
  });

  // Fix round 1, C5/C7: GitHub holds the full backup for 30 days, and blob
  // deletion is a manual sweep (scripts/sweep-deleted-blobs.ts), not a
  // scheduled job.
  it("discloses GitHub as the backup's home and that file deletion is manual", async () => {
    render(await PrivacyPage());
    expect(screen.getAllByText(/GitHub/).length).toBeGreaterThan(0);
    expect(
      screen.getByText(/no scheduled job that does this on its own/i),
    ).toBeInTheDocument();
  });

  // Fix round 1, C6: Open-Meteo (stop coordinates + dates) and Frankfurter
  // (currency pairs) were outbound and undisclosed.
  it("discloses Open-Meteo and Frankfurter as outbound third parties", async () => {
    render(await PrivacyPage());
    expect(screen.getByText(/Open-Meteo/)).toBeInTheDocument();
    expect(screen.getByText(/Frankfurter/)).toBeInTheDocument();
  });

  // Fix round 1: PushSubscription also stores timezone, a derived device
  // label and last-seen — "nothing that identifies the Device beyond that"
  // was false.
  it("discloses the device timezone and label stored with a push subscription", async () => {
    render(await PrivacyPage());
    expect(screen.getByText(/timezone that Device last reported/i)).toBeInTheDocument();
  });

  // Fix round 1: Activity (every create/update/delete) and FeedbackNote were
  // both missing from "what TEEPEE collects" entirely.
  it("discloses Activity and Feedback notes", async () => {
    render(await PrivacyPage());
    expect(screen.getByText(/logged as an Activity/i)).toBeInTheDocument();
    expect(screen.getByText(/Feedback notes\./)).toBeInTheDocument();
  });

  // Fix round 1: Google OAuth tokens (Account.access_token/refresh_token/
  // id_token/scope, Session.sessionToken) were undisclosed. Fix round 2, N5:
  // id_token itself was still missing from the list.
  it("discloses the stored Google OAuth tokens, including the ID token", async () => {
    render(await PrivacyPage());
    expect(screen.getByText(/access token, refresh token, ID token/i)).toBeInTheDocument();
  });

  // Fix round 2, N1: Anthropic was undisclosed, and must be worded so it
  // stays true whether ANTHROPIC_API_KEY is set or not (lib/ai.ts's
  // isAiConfigured gate, flippable per README.md with no code change) — so
  // the page must not simply assert it as a live, unconditional contact.
  it("discloses Anthropic as an optional, admin-gated AI assist", async () => {
    render(await PrivacyPage());
    expect(screen.getByText(/Anthropic \(Claude\)/)).toBeInTheDocument();
    expect(
      screen.getByText(/off unless I\s*turn it on/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/the entire text you paste/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/the file you choose to import/i)).toBeInTheDocument();
    expect(screen.getByText(/only if you confirm something it found/i)).toBeInTheDocument();
  });

  // Fix round 2, N2/N6: "private build artifact" asserted a GitHub repo
  // visibility this repo cannot confirm, and implied the Admin's own copy
  // is made only after the 30-day window rather than during it.
  it("does not characterise the GitHub backup artifact as private", async () => {
    render(await PrivacyPage());
    expect(screen.queryByText(/private build artifact/i)).not.toBeInTheDocument();
    expect(
      screen.getByText(/During that window I also copy/i),
    ).toBeInTheDocument();
  });

  // Fix round 2, N3: the admin-notify push only fires on a NEW error
  // signature (lib/error-sink.ts), and only when ADMIN_EMAILS/a Device is
  // configured — not unconditionally on every server error.
  it("states the admin push only fires on a new error signature", async () => {
    render(await PrivacyPage());
    expect(
      screen.getByText(/first time a given server-side failure/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/a repeat of the\s*same failure only bumps a count/i),
    ).toBeInTheDocument();
  });

  // Fix round 2, N4: vercel.json only runs `prisma migrate deploy` when
  // VERCEL_ENV=production, not on every deploy.
  it("scopes the migration claim to a production deploy", async () => {
    render(await PrivacyPage());
    expect(
      screen.getByText(/runs the database migration on a production/i),
    ).toBeInTheDocument();
  });

  // Fix round 2, pre-existing cheap fix: the Globe is account-level, not
  // Trip content (CONTEXT.md) — Markers must not be listed under "Everything
  // you put in a Trip".
  it("lists the Globe separately from Trip content", async () => {
    render(await PrivacyPage());
    expect(screen.getByText(/Your Globe\./)).toBeInTheDocument();
    expect(
      screen.queryByText(/Globe Markers/i),
    ).not.toBeInTheDocument();
  });

  // Fix round 2: the missing test for C4's narrowed share-token wording —
  // the subtlest correction on the page, and the one round 1 shipped
  // without a pin.
  it("narrows the share-token redaction to the analytics payload only", async () => {
    render(await PrivacyPage());
    expect(
      screen.getByText(/stripped\s*before the page view is sent to analytics/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/still appears,\s*unredacted, in an Error report/i),
    ).toBeInTheDocument();
  });

  // Fix round 3, N1: the activity-suggestion payload was incomplete —
  // server/actions/ai.ts:51-55 loads every existing Item title on the Stop
  // and lib/ai.ts:97-100 inlines them into the prompt as "Avoid
  // suggesting: …". That's Traveller-authored content and belongs in the
  // colon-introduced exhaustive list of what leaves the system.
  it("discloses that existing Item titles are sent with an activity suggestion", async () => {
    render(await PrivacyPage());
    expect(
      screen.getByText(/titles of the Items already on that Stop/i),
    ).toBeInTheDocument();
  });

  // Fix round 3, second item: silence on who can read a GitHub Actions
  // artifact reads as an implicit "it's protected" in a section headed
  // "who it is shared with". This is a mechanism claim (stable under
  // either repo-visibility setting), not a visibility claim — same shape
  // as the Anthropic on/off wording.
  it("states the GitHub artifact's visibility mechanism without asserting a setting", async () => {
    render(await PrivacyPage());
    expect(
      screen.getByText(/exactly who can read the repository it/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/I can tell you what it is today/i),
    ).toBeInTheDocument();
  });

  it("discloses the Sign-in link path: the typed address, one email, a token that expires in a day (spec 2026-10-01 §B5)", async () => {
    render(await PrivacyPage());
    // "Sign-in link" legitimately appears in three places (the disclosure
    // li, the access-requests li, and the Resend third-party li), so this
    // checks presence rather than a single-element match.
    expect(screen.getAllByText(/sign-in link/i).length).toBeGreaterThan(0);
    expect(document.body.textContent).toMatch(/one email/i);
    expect(document.body.textContent).toMatch(/expires after a day|expires in 24 hours/i);
    expect(document.body.textContent).not.toMatch(/Google sign-in only/);
  });

  it("names Speed Insights as page-timing only", async () => {
    render(await PrivacyPage());
    expect(screen.getByText(/Vercel Speed Insights/)).toBeInTheDocument();
    expect(document.body.textContent).toMatch(/page timing only, no Trip content/i);
    expect(document.body.textContent).not.toMatch(/Beyond that one page-view counter/);
  });

  // Spec 2026-10-08 §H: the intro says plainly what Teepee is, in the
  // maintainer's own voice, with no "not a legal document, just…" framing.
  it("opens in the first person without 'not a…, just…' framing", async () => {
    render(await PrivacyPage());
    expect(document.body.textContent).toMatch(/I run Teepee/);
    expect(document.body.textContent).not.toMatch(/not a legal document|just an accurate account|not a public product/i);
    expect(document.body.textContent).not.toMatch(/\bwe\b/i);
  });

  it("says what Usage records, what it never holds and who reads it", async () => {
    render(await PrivacyPage());
    const text = document.body.textContent!.replace(/\s+/g, " ");
    expect(text).toContain("which I call Usage");
    expect(text).toContain("when the screen belongs to a trip, to that trip and the stage it was at (sketching, planning, final prep, travelling or past)");
    expect(text).toContain("whether it came from the main Teepee site or the beta");
    expect(text).toContain("never holds anything you typed");
    expect(text).toContain("opening a trip’s share link while you are signed in is noted, with no trip attached");
    expect(text).toContain("Usage records nothing while you are signed out");
    expect(text).not.toContain("Nothing is recorded while you are signed out");
    expect(text).toContain("Inside Teepee, only an Admin can see Usage, and only as counts, never record by record");
    expect(text).toContain("I, as the person who runs Teepee, can read the records in the database like everything else there");
    expect(text).toContain("stored with the same database host as your trips and is included in the same nightly backups");
    expect(text).toContain("not sent to any analytics or advertising company");
    expect(text).not.toContain("not shared with or sent to anyone else");
    expect(text).toContain("no cookies beyond the one that keeps you signed in");
    expect(text).toContain("records wait in your browser’s local storage with your account’s id");
    expect(text).toContain("sent within about half a minute when you are online and later if you were offline");
    expect(text).not.toContain("sent straight away when you are online");
    expect(text).toContain("at most 500 are kept, and signing out clears them");
  });

  it("no longer claims there is no other analytics without naming Usage", async () => {
    render(await PrivacyPage());
    const text = document.body.textContent!.replace(/\s+/g, " ");
    expect(text).toContain("and Teepee’s own Usage record and Share visits, there is no other analytics");
    expect(text).not.toContain("page timings, there is no other analytics");
  });

  it("says how long Usage is kept", async () => {
    render(await PrivacyPage());
    const text = document.body.textContent!.replace(/\s+/g, " ");
    expect(text).toContain("180 days after Teepee received them");
    expect(text).toContain("counted from when it arrived");
    expect(text).toContain("until that backup itself expires");
    expect(text).toContain("pointing at a trip or an account that no longer exists");
  });

  it("says what a Share visit holds, what it never holds and who reads it", async () => {
    render(await PrivacyPage());
    const text = document.body.textContent!.replace(/\s+/g, " ");
    expect(text).toContain("Share visits.");
    expect(text).toContain("which of its pages you opened (the trip, its photo album or its snack board)");
    expect(text).not.toContain("two pages");
    expect(text).toContain("Your browser also keeps when you last visited that link");
    expect(text).toContain("a random code your browser makes up and keeps for that one link");
    expect(text).toContain("It never holds your IP address, your name or anything that says who you are");
    expect(text).toContain("it is different on every link");
    expect(text).toContain("The people on the trip see how many times their link was opened, by how many visitors, and when it was last opened")
    expect(text).not.toContain("and nothing more")
    expect(text).toContain("those opens are left out of the count of visitors");
    expect(text).toContain("An Admin sees the counts by day, country and device");
    expect(text).toContain("The Share page says so in its footer");
  });

  it("says where the Share visit code lives and that it is not a cookie", async () => {
    render(await PrivacyPage());
    const text = document.body.textContent!.replace(/\s+/g, " ");
    expect(text).toContain("kept in your browser’s local storage, not in a cookie");
  });

  it("says how long Share visits are kept", async () => {
    render(await PrivacyPage());
    const text = document.body.textContent!.replace(/\s+/g, " ");
    expect(text).toContain("180 days");
    expect(text).toContain("Share visits are deleted 180 days after they were recorded");
  });

  it("lists Share visits among what the GitHub backup holds", async () => {
    render(await PrivacyPage());
    const text = document.body.textContent!.replace(/\s+/g, " ");
    expect(text).toContain("error report, Usage record and Share visit in it");
  });
});
