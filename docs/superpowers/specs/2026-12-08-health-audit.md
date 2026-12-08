# Teepee health audit, December 2026 — spec

Agreed with Cam on 2026-12-08 (grill session). A read-and-report audit of the
codebase and the design, ahead of a native mobile port in 2027. **No fixes in
this round**; the output is triaged into later specs.

## Out of scope

- Dark theme.
- Fixing anything (one exception: the audit harness itself may gain what it needs to run).
- Re-raising anything decided in `docs/audits/2026-11-20-polish-decisions.md`
  or `docs/audits/2026-11-24-usage-decisions.md`.
- The open Feedback notes.

## Part 1 — Design-system drift, read from the code

- **Token drift:** every raw value that bypasses the tokens in `app/globals.css`
  (`@theme`). That covers hex/rgb/hsl colours, arbitrary Tailwind values
  (`p-[13px]`, `text-[15px]`, `rounded-[28px]`, …), off-scale spacing, radius,
  font size and weight, z-index, shadow, and motion duration and easing.
  Report counts per file, the hotspots, and the nearest token each raw value
  should have been. The counts come from a committed script, and the report
  quotes the command that reproduces them.
- **Primitives:** check `COMPONENTS.md` and `DESIGN-BRIEF.md` §A6 against
  `components/ui`. Find hand-rolled lookalikes of the shared primitives (Card,
  StatTile, badges, buttons, sheets/dialogs, section headers, empty states),
  and primitives that are unused or used only once (use `knip`).
- **Overlays and patterns:** the current dialog / sheet / popover family. This
  updates structure audit §4 (2026-11-27) rather than starting over.
- **Docs drift:** places where `COMPONENTS.md` and `DESIGN-BRIEF.md` no
  longer describe the code.

## Part 2 — Design review, from screenshots

- **Profiles:** phone, 402 wide (WebKit iPhone 17 profile), and desktop, 1440
  wide. Light theme only.
- **Data:** a local DB with the demo seed, which already has one trip per
  **Phase**, all relative to today (on 2026-12-08: EU Christmas 2026 and Great
  Ocean Road are Travelling, Alpine is Planning, Blue Mountains is Final prep,
  Japan someday is Sketching, Spirit of Tassie is Past). It also has the
  harness's own "Layout audit — empty" trip, which covers the near-empty case.
  Maps, Anthropic and Nominatim keys are blank, and their hosts are blocked.
- **Coverage:**
  - Every route in the full EU trip.
  - The Phase-sensitive routes on each Phase trip.
  - Every trip route on the empty trip.
  - Landing, Share, New trip, the Trips list, Globe, Account, Help and
    What's new.
- **Verdict per page:** does the page make sense for this Phase? Also check
  empty or dead space, hierarchy, density, whether the primary action is
  obvious, and anything inconsistent with sibling pages. Every finding cites
  a screenshot.

## Part 3 — Native readiness (planning for Swift/Kotlin, with React Native notes)

- **API surface:** map every `"use server"` action file to the domain
  operations it performs. Mark what a native client could not call today.
  Check how far `/api/mcp` already covers those operations, and whether it
  could seed a real app API.
- **Logic location:** pure `lib/` code, which can be lifted out or turned into
  a spec, versus logic tangled into actions and components.
- **Web-only dependencies and their native equivalents:**
  - service worker and offline outbox
  - view transitions
  - Google Maps JS
  - CSS-only motion
  - Radix
  - PWA push
  - anything else found
- **Spec readiness:** could a SwiftUI developer rebuild the tokens and
  primitives from what's written down? List what's missing.
- **React Native difference:** where the answer would change under RN/Expo,
  a one-line flag.

## Output

- `docs/audits/2026-12-08-health-audit.md`: Parts 1–3, plus **one ranked fix
  list**. Rank by severity × reach. Tag each item **carries to native** or
  **web-only**; web-only polish ranks below things that carry over.
- A published, private artifact page: screenshots side by side per page and
  Phase, findings beside them, and the ranked list.
- Screenshots never go into git.
