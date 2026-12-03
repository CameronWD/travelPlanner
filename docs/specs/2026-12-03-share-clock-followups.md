# Share clock follow-ups (2026-12-03)

Agreed with Cam on 2026-12-03, after `docs/specs/2026-12-03-share-clock-and-leftovers.md`
merged as `a35adb4e`. Six decisions; four are built here, two wait on Cam's pick
from a visual comparison.

## S1. A leg that leaves on the Stop's depart date is a departure, not a side trip

A Transport no journey claims keeps its base Stop current while it is under way
(a day trip). That rule must not apply when the leg departs on or after the base
Stop's depart date, read in that Stop's zone: that is the Travellers leaving.
A one-way Trip's last leg to a place not marked Home then reads as spec A2
requires: no Stop current, no "here", nothing opened, every Stop done and the
route travelled.

## S2. The trip card agrees during a side trip

While a side trip is under way and its base Stop is current, the trip card shows
its Stop state for that Stop ("Night 2 of 4"), not "On the way to" the next Stop.
The Right now heading still reads "Travelling to …".

## S3. One today on the page

When the Travellers are in a Stop, the Right now card already reads that Stop's
own date. The card's "today" link and Day by day's today marker read the same
date, so the page never shows two different todays.

## S4. Day 1's leaving line names the Stop

"Leaving today · Flight to Munich · departs 09:40": when the Transport arrives at
a Stop, the line prints the Stop's name, not the raw arrival place
("Munich (MUC)"). A Transport that arrives somewhere that is not a Stop keeps its
arrival place.

## S5. The Share map picture fills its frame on desktop (Cam picked B)

From `lg` up, the map frame takes the shape of the picture it shows, so the
picture fills it with nothing cropped and no bands at any width:

- where the map spans both columns, a wide picture (3:1) and a 3:1 frame;
- where it sits in one column, the existing 2:1 picture and a 2:1 frame.

Below `lg` nothing changes (the 2:1 picture in the fixed-height frame). The live
map, which replaces the picture on "Explore map", uses the same frame. The wide
picture leaves a margin around the route so no pin sits under "Explore map",
the off-frame chip or the Google logo.

## S6. The Trip Home cover band shows the whole route (Cam picked C)

The cover band's route snapshot is requested in a shape made for the band: a
phone shape below 480px, a middle shape from 480px, and a wide shape from `sm` (640px) up. It is shown whole, never
cropped, so the Google logo and attribution stay visible. Because the band's
width is fluid, a width between the two shapes leaves slim bands; those take the
colour of the map picture's sea, so they read as more map. The polaroid covers
(3:4 and square) are unchanged.

Correction to what Cam was shown: the comparison page drew the bands in the
app's pale `--map-fill`, not the map's sea colour. S6 uses the sea colour.

## Verification

Per-task checks per CLAUDE.md; `npm test`, build and integration once for the
branch. No `Resolves-Feedback:` trailer.
