# The compact Weather card everywhere

Agreed with Cam 2026-12-02. Glossary changes are in CONTEXT.md (**Weather card**, **Today view**, **Day view**).

**Problem.** This morning's phone-polish batch put a small Weather card (92px: high, low and condition) on the phone while Travelling and on the Share page. It saves 48px over the compact card (140px) and loses the daylight arc. The saving is not worth the lost information.

**Rule.** One card everywhere a phone-sized Weather card is shown: the compact one.

- **Today view (phone, Travelling):** the day line shows the compact card. Its loading placeholder is the compact skeleton.
- **Day view (phone, Travelling):** the compact card, the same one the Day view shows on a phone in any other phase. Its loading placeholder is the compact skeleton.
- **Share link's Right now card:** the compact card. Its loading placeholder is the compact skeleton. It still renders nothing when the weather load fails.
- **No tap-to-open.** The card is not a button and has no button over it. `WeatherOpener` and its test are deleted.

**Stays.**
- The `mini` size of `WeatherCard` and `WeatherCardSkeleton`, the flat-fill scene, and their tests. It is kept alive and used nowhere.
- The `weather-detail-opened` usage action stays defined (lists and labels) so old records still read; nothing records it any more.
- The app on desktop is unchanged. The Share page's Right now card shows the compact card at every width, desktop included.

**Before it goes live.** Screenshots of the three places on a phone-width screen, for Cam to look at, before the branch is merged.
