# 0087. TEEPEE calls no model: the Claude connection is the assistant

## Status
Accepted (2026-12-19). Continues ADR 0085. Decided with Cam (`docs/specs/2026-12-19-second-round-of-cuts.md`). No existing ADR is wholly about a removed feature, so none is superseded.

## Context

ADR 0085 set the test for keeping a feature: is it worth building twice and keeping in step, once on the site and once in the Swift app. Forks and Chapters failed it. The spec for that round ended with a list of next candidates, and this is the second round, judged by the same test.

Eight things fail it: Print (the print page of a Trip), Search (the box and ⌘K), What's around (the nearby-places sheet and its switch in a Trip's Settings), the large Weather card (weather keeps one compact card), Summary, "Suggest activities" on the Wishlist's add menu, Reviews and Booking import.

Three of them are the only places TEEPEE called a model: suggested activities, Reviews and Booking import. Together they kept the Anthropic SDK, an API key, model settings, a spend record for Reviews and Booking import, a per-person permission to start a Review, and an AI spend line on Admin → Usage. All of that would also have to be built into the Swift app, or the two would drift.

Separately, the Claude connection (ADR 0071) already lets a Traveller's own Claude read and build their Trips as them. Its `review-plan` prompt asks Claude to check a plan, and its attachment reads let Claude read a booking and add it with the plan-writing tools.

## Decision

The eight features above are removed, with no exception for the site.

1. **TEEPEE calls no model.** The app made model calls in exactly three places and now makes none. The Anthropic SDK, the key, the model settings, the spend metering code and its line on Admin → Usage are deleted. The reasons are that there is no key to hold, no spend to meter, nothing to build twice, and the Traveller's own Claude does the work.
2. **The Claude connection is the assistant.** It is unchanged apart from losing `review_trip`, `list_reviews` and `get_review`. It still offers the `review-plan`, `plan-day`, `check-day` and `pack-for` prompts, attachment reads and the plan-writing tools, so a Traveller's own Claude can check a plan or read a booking and add it. Help says so in one line, and so does the Release note.
3. **Flags are surfaced where they matter.** With Summary gone, a Flag shows in Next steps and on the day it touches. While Travelling, Next steps lists only what matters on the road, as before, and "See all" opens every Flag. A drive whose times are shorter than its Travel time can be Marked fine from its day; that action used to live only on Summary.
4. **No row is deleted.** `schema.prisma` no longer declares `Review`, `Finding`, `AiUsage` or `User.reviewPermission` (or, from this round's first stage, `Trip.whatsAroundEnabled` and `NearbyCache`), but the database keeps the tables, the columns and every row. Two held branches, `chore/cut-leaves-drop-columns` and `chore/cut-ai-drop-columns`, each hold one migration that drops them. Neither merges without the owner's say-so, and the DEPLOY notes say when each may. Deleting a Trip still removes its old Review and Finding rows through the database's own foreign keys, which `test/integration/trip-delete-with-old-rows.test.ts` pins.
5. **Usage names are kept.** The names for removed screens and actions stay in the closed lists and labels of ADR 0078, so stored records still read on Admin → Usage. Nothing new is recorded under them.

## Alternatives

- **Keep Reviews as the one AI feature.** Rejected. It alone would keep the SDK, the key, the metering, the permission and an Admin section alive, on the site and in the Swift app, for something a Traveller's own Claude can already do through the connection.
- **Switch the features off and keep the code.** Rejected, for the reasons given in ADR 0085: the code would still have to be carried and kept in step.

## Consequences

- Adding an AI feature back means reintroducing the SDK, the key, the metering, the permission and the Admin section, so it needs a new decision.
- A Traveller without a Claude account has no assistant. They can still plan, and the Flags and Next steps tell them what needs attention.
- Old Reviews can no longer be read in the app. Their rows stay in the database until `chore/cut-ai-drop-columns` merges.
- The key and model environment variables are no longer read, and can be removed from the Vercel project after the deploy.
