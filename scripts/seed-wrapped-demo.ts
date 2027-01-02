import { db } from "../lib/db";
import { addDays, todayISO } from "../lib/dates";
import { zonedWallTimeToInstant } from "../lib/tz";
import { assignTripSlug } from "../lib/trip-slug-store";
import { generateKey, getStorage } from "../lib/storage";
import { scheduleBlobDeletion } from "../lib/blob-retention";
import { gradientPng } from "../lib/demo/cover-image";
import { integrationDatabaseUrl } from "../test/helpers/local-db";

const SHARE_TOKEN = "00000000-0000-4000-8000-77a99ed00001";
const HOME = { name: "Gold Coast", lat: -28.0167, lng: 153.4, timezone: "Australia/Brisbane" };

const PLACES = {
  London: { country: "United Kingdom", code: "gb", lat: 51.5074, lng: -0.1278, timezone: "Europe/London" },
  Paris: { country: "France", code: "fr", lat: 48.8566, lng: 2.3522, timezone: "Europe/Paris" },
  Strasbourg: { country: "France", code: "fr", lat: 48.5734, lng: 7.7521, timezone: "Europe/Paris" },
  Munich: { country: "Germany", code: "de", lat: 48.1351, lng: 11.582, timezone: "Europe/Berlin" },
  Salzburg: { country: "Austria", code: "at", lat: 47.8095, lng: 13.055, timezone: "Europe/Vienna" },
  Vienna: { country: "Austria", code: "at", lat: 48.2082, lng: 16.3738, timezone: "Europe/Vienna" },
  Prague: { country: "Czechia", code: "cz", lat: 50.0755, lng: 14.4378, timezone: "Europe/Prague" },
};
type Place = keyof typeof PLACES;

const PHOTOS = [
  gradientPng("#fbbf24", "#0e7490", 900, 600),
  gradientPng("#f472b6", "#312e81", 600, 900),
  gradientPng("#34d399", "#064e3b", 800, 800),
  gradientPng("#fca5a5", "#7f1d1d", 1280, 540),
  gradientPng("#c4b5fd", "#1e3a8a", 600, 750),
  gradientPng("#fde68a", "#9a3412", 960, 540),
  gradientPng("#99f6e4", "#134e4a", 540, 960),
];

interface Traveller {
  id: string;
}

interface Leg {
  mode: string;
  from: Place | "Home";
  to: Place | "Home";
  dep?: [day: number, time: string];
  arr?: [day: number, time: string];
}

interface SnackSpec {
  day: number;
  name: string;
  scores: (number | null)[];
  comments?: string[];
  photo?: boolean;
}

interface TripSpec {
  name: string;
  wrapped: boolean;
  members: Traveller[];
  stops: [place: Place, nights: number][];
  legs: Leg[];
  journal: { day: number; by: number; body: string }[];
  snacks: SnackSpec[];
}

const CAPTIONS = [
  "",
  "First coffee.",
  "Lost, happily.",
  "The light on the way back was worth the detour.",
  "We said one museum. It was three, and the third one had the good chairs.",
  "Cold hands, warm bakery.",
  "Found the market everyone kept mentioning and stayed until they started folding the stalls away around us, still arguing about which queue was longer.",
  "Again with the stairs.",
];

const LONG_CAPTION = (
  "We walked the long way round because neither of us would admit the map was upside down. " +
  "Somewhere past the third church the snow started properly, and we ducked into a café with fogged windows and one free table. ".repeat(20)
).slice(0, 1399) + ".";

const SIXTY_CHARS = "Warm cinnamon plum dumplings with poppy seed butter and rum!";

const FIXTURE: SnackSpec[] = [
  { day: 13, name: "Kaiserschmarrn", scores: [10, 10] },
  { day: 4, name: "Pain au chocolat", scores: [9, 9] },
  { day: 17, name: "Sachertorte", scores: [9, 8] },
  {
    day: 7,
    name: "Glühwein",
    scores: [9, 4],
    comments: ["Christmas in a cup.", "Hot cough syrup with a deposit on the mug."],
  },
  { day: 8, name: "Flammekueche", scores: [8, 8] },
  { day: 10, name: "Käsespätzle", scores: [8, 9] },
  { day: 21, name: "Svíčková", scores: [7, 9] },
  { day: 11, name: "Pretzel", scores: [8, 6] },
  { day: 22, name: "Trdelník", scores: [4, 3], comments: ["", "a cinnamon tube of regret"] },
  { day: 23, name: "Klobása", scores: [5, 4] },
];

// Every filler is one point apart and no score over 8, so the fixture keeps the favourite, the split and the bottom two.
const FILLERS: [day: number, name: string, a: number | null, b: number][] = [
  [0, "Sausage roll", 7, 6],
  [1, "Fish and chips", 7, 8],
  [1, "Sticky toffee pudding", 8, 7],
  [2, "Scotch egg", 6, 5],
  [2, "Crumpets", 7, 6],
  [3, "Croissant", 8, 7],
  [4, "Crêpe au sucre", 7, 8],
  [5, "Croque monsieur", 7, 6],
  [6, "Macarons", 6, 7],
  [6, "Onion soup", null, 7],
  [7, "Kougelhopf", 6, 7],
  [8, "Bredele biscuits", 7, 6],
  [9, "Weisswurst", 6, 5],
  [10, "Roasted almonds", 8, 7],
  [11, "Apple strudel", 7, 8],
  [12, "Mozartkugel", 7, 8],
  [12, "Salzburger Nockerl", 8, 7],
  [13, "Bosna", 7, 8],
  [14, "Kasnocken", 8, 7],
  [14, "Topfenstrudel", 7, 8],
  [15, "Käsekrainer", 7, 6],
  [16, "Wiener schnitzel", 7, 8],
  [18, SIXTY_CHARS, 8, 7],
  [19, "Punschkrapfen", 6, 7],
  [19, "Maroni", 7, 6],
  [20, "Medovník", 7, 8],
  [22, "Chlebíčky", 7, 6],
];

const FULL_STOPS: TripSpec["stops"] = [
  ["London", 3],
  ["Paris", 4],
  ["Strasbourg", 2],
  ["Munich", 3],
  ["Salzburg", 3],
  ["Vienna", 5],
  ["Prague", 4],
];

function fullJournal(): TripSpec["journal"] {
  const entries: TripSpec["journal"] = [];
  for (let day = 0; day < 24; day++) {
    const both = day % 3 !== 1 || day === 16;
    for (const by of both ? [0, 1] : [day % 2]) {
      entries.push({ day, by, body: CAPTIONS[(day * 3 + by * 5) % CAPTIONS.length] });
    }
  }
  const long = entries.find((e) => e.day === 16 && e.by === 0)!;
  long.body = LONG_CAPTION;
  return entries.slice(0, 41);
}

function trips(sam: Traveller, alex: Traveller, jo: Traveller): TripSpec[] {
  return [
    {
      name: "Wrapped: full",
      wrapped: true,
      members: [sam, alex],
      stops: FULL_STOPS,
      legs: [
        { mode: "FLIGHT", from: "Home", to: "London", dep: [0, "06:00"], arr: [0, "18:00"] },
        { mode: "TRAIN", from: "London", to: "Paris", dep: [3, "09:01"], arr: [3, "12:20"] },
        { mode: "TRAIN", from: "Paris", to: "Strasbourg", dep: [7, "10:25"], arr: [7, "12:11"] },
        { mode: "TRAIN", from: "Strasbourg", to: "Munich" },
        { mode: "TRAIN", from: "Munich", to: "Salzburg", dep: [12, "11:55"], arr: [12, "13:45"] },
        { mode: "TRAIN", from: "Salzburg", to: "Vienna" },
        { mode: "TRAIN", from: "Vienna", to: "Prague", dep: [20, "08:10"], arr: [20, "12:10"] },
        { mode: "FERRY", from: "Prague", to: "Prague", dep: [22, "14:00"], arr: [22, "14:40"] },
        { mode: "FLIGHT", from: "Prague", to: "Home", dep: [24, "11:00"], arr: [25, "17:00"] },
      ],
      journal: fullJournal(),
      snacks: [
        ...FIXTURE.map((s) => ({ ...s, photo: true })),
        ...FILLERS.map(([day, name, a, b], i) => ({ day, name, scores: [a, b], photo: i % 5 !== 3 || (day >= 12 && day < 15) })),
      ],
    },
    {
      name: "Wrapped: thin",
      wrapped: false,
      members: [sam, alex],
      stops: [["Paris", 2], ["Strasbourg", 2]],
      legs: [{ mode: "TRAIN", from: "Paris", to: "Strasbourg", dep: [2, "10:25"], arr: [2, "12:11"] }],
      journal: [
        { day: 0, by: 0, body: "Made it." },
        { day: 1, by: 1, body: "" },
        { day: 2, by: 0, body: "Train window." },
        { day: 3, by: 1, body: "Last night, already." },
      ],
      snacks: [],
    },
    {
      name: "Wrapped: solo",
      wrapped: true,
      members: [sam],
      stops: [["Munich", 3], ["Salzburg", 3], ["Vienna", 4]],
      legs: [
        { mode: "TRAIN", from: "Munich", to: "Salzburg", dep: [3, "11:55"], arr: [3, "13:45"] },
        { mode: "BUS", from: "Salzburg", to: "Vienna" },
      ],
      journal: Array.from({ length: 10 }, (_, day) => ({ day, by: 0, body: CAPTIONS[day % CAPTIONS.length] })),
      snacks: [
        "Pretzel", "Leberkäse", "Dampfnudel", "Mozartkugel", "Kasnocken",
        "Bosna", "Sachertorte", "Wiener schnitzel", "Maroni",
      ].map((name, i) => ({ day: i, name, scores: [[8, 6, 7, 9, 5, 8, 10, 7, 6][i]], photo: true })),
    },
    {
      name: "Wrapped: three",
      wrapped: true,
      members: [sam, alex, jo],
      stops: [["Vienna", 3], ["Prague", 3], ["Munich", 2]],
      legs: [
        { mode: "TRAIN", from: "Vienna", to: "Prague", dep: [3, "08:10"], arr: [3, "12:10"] },
        { mode: "CAR", from: "Prague", to: "Munich" },
      ],
      journal: [
        ...[0, 1, 2].map((by) => ({ day: 1, by, body: CAPTIONS[by + 2] })),
        ...[0, 1, 2].map((by) => ({ day: 4, by, body: CAPTIONS[by + 4] })),
        ...[0, 1, 2].map((by) => ({ day: 7, by, body: CAPTIONS[by + 1] })),
        { day: 2, by: 0, body: "Palace gardens." },
        { day: 5, by: 1, body: "Bridge before breakfast." },
        { day: 6, by: 2, body: "" },
      ],
      snacks: (
        [
          [0, "Sachertorte", 9, 8, 7],
          [0, "Käsekrainer", 7, 7, 7],
          [1, "Wiener schnitzel", 8, 9, 9],
          [2, "Punschkrapfen", 5, 8, 3],
          [2, "Maroni", 6, 6, 7],
          [3, "Svíčková", 9, 7, 8],
          [4, "Trdelník", 3, 6, 4],
          [4, "Klobása", 7, 5, 6],
          [5, "Medovník", 8, 8, 8],
          [6, "Weisswurst", 4, 7, 5],
          [6, "Pretzel", 7, 8, 6],
          [7, "Käsespätzle", 9, 9, 8],
        ] as const
      ).map(([day, name, a, b, c]) => ({ day, name, scores: [a, b, c], photo: true })),
    },
  ];
}

async function addPhoto(tripId: string, targetType: "JOURNAL" | "SNACK", targetId: string, index: number, uploadedById: string) {
  const bytes = PHOTOS[index % PHOTOS.length];
  const filename = `wrapped-${index}.png`;
  const row = await db.attachment.create({
    data: { tripId, targetType, targetId, filename, mime: "image/png", size: bytes.length, url: "", uploadedById },
  });
  const key = generateKey({ trip: tripId }, row.id, filename);
  await getStorage().save(key, bytes, "image/png");
  await db.attachment.update({ where: { id: row.id }, data: { storageKey: key, url: `/api/attachments/${row.id}` } });
  return row.id;
}

async function removeEarlier(names: string[]) {
  const old = await db.trip.findMany({ where: { name: { in: names } }, select: { id: true } });
  for (const { id } of old) {
    const files = await db.attachment.findMany({ where: { tripId: id }, select: { storageKey: true, smallKey: true } });
    await scheduleBlobDeletion(files.flatMap((f) => [f.storageKey, f.smallKey]));
    // Otherwise the slug stays held by the deleted Trip and a re-run gets "-2" addresses.
    await db.tripSlug.deleteMany({ where: { tripId: id } });
    await db.trip.delete({ where: { id } });
  }
}

async function createTrip(spec: TripSpec, endDate: string) {
  const nights = spec.stops.reduce((sum, [, n]) => sum + n, 0);
  const startDate = addDays(endDate, -nights);
  const date = (day: number) => addDays(startDate, day);
  const joined = Date.parse(`${addDays(startDate, -60)}T00:00:00Z`);

  const trip = await db.trip.create({
    data: {
      name: spec.name,
      startDate,
      endDate,
      homeCurrency: "AUD",
      homeName: HOME.name,
      homeLat: HOME.lat,
      homeLng: HOME.lng,
      homeCountryCode: "au",
      homeTimezone: HOME.timezone,
      wrappedAt: spec.wrapped ? new Date() : null,
      createdById: spec.members[0].id,
      members: {
        create: spec.members.map((m, i) => ({
          userId: m.id,
          role: i === 0 ? "owner" : "member",
          createdAt: new Date(joined + i * 60_000),
        })),
      },
    },
  });
  const slug = await assignTripSlug(db, trip.id, trip.name);

  const stopIds = new Map<Place, string>();
  let day = 0;
  for (const [sortOrder, [name, stay]] of spec.stops.entries()) {
    const p = PLACES[name];
    const stop = await db.stop.create({
      data: {
        tripId: trip.id,
        name,
        country: p.country,
        countryCode: p.code,
        lat: p.lat,
        lng: p.lng,
        timezone: p.timezone,
        arriveDate: date(day),
        departDate: date(day + stay),
        sortOrder,
      },
    });
    stopIds.set(name, stop.id);
    day += stay;
  }

  const zone = (end: Place | "Home") => (end === "Home" ? HOME.timezone : PLACES[end].timezone);
  await db.transport.createMany({
    data: spec.legs.map((leg, sortOrder) => ({
      tripId: trip.id,
      mode: leg.mode,
      fromStopId: leg.from === "Home" ? null : stopIds.get(leg.from)!,
      toStopId: leg.to === "Home" ? null : stopIds.get(leg.to)!,
      depIsHome: leg.from === "Home",
      arrIsHome: leg.to === "Home",
      depPlace: leg.from === "Home" ? HOME.name : leg.from,
      arrPlace: leg.to === "Home" ? HOME.name : leg.to,
      depAt: leg.dep ? zonedWallTimeToInstant(date(leg.dep[0]), leg.dep[1], zone(leg.from)) : null,
      arrAt: leg.arr ? zonedWallTimeToInstant(date(leg.arr[0]), leg.arr[1], zone(leg.to)) : null,
      bookingState: leg.mode === "CAR" ? "NONE" : "BOOKED",
      bookingStateSet: leg.mode !== "CAR",
      sortOrder,
    })),
  });

  for (const [i, entry] of spec.journal.entries()) {
    const authorId = spec.members[entry.by].id;
    const photoId = await addPhoto(trip.id, "JOURNAL", date(entry.day), i, authorId);
    await db.journalEntry.create({
      data: { tripId: trip.id, date: date(entry.day), body: entry.body, authorId, photoId },
    });
  }

  const snacks = [...spec.snacks].sort((a, b) => a.day - b.day);
  for (const [i, s] of snacks.entries()) {
    const snack = await db.snack.create({
      data: {
        tripId: trip.id,
        date: date(s.day),
        name: s.name,
        addedById: spec.members[0].id,
        createdAt: new Date(zonedWallTimeToInstant(date(s.day), "12:00", "UTC").getTime() + i * 60_000),
        verdicts: {
          create: s.scores.map((score, who) => ({
            authorId: spec.members[who].id,
            score,
            comment: s.comments?.[who] ?? "",
          })),
        },
      },
    });
    if (s.photo) await addPhoto(trip.id, "SNACK", snack.id, i + 2, spec.members[0].id);
  }

  return { id: trip.id, slug, date, stopIds };
}

async function addMunichDay(tripId: string, stopId: string, date: string) {
  const plan: [title: string, category: string, startTime: string | null][] = [
    ["Viktualienmarkt breakfast", "FOOD", "08:30"],
    ["Marienplatz glockenspiel", "SIGHTSEEING", "11:00"],
    ["Frauenkirche tower", "SIGHTSEEING", "11:45"],
    ["Beer hall lunch", "FOOD", "13:00"],
    ["Residenz", "SIGHTSEEING", "14:30"],
    ["Surfers at the Eisbach", "ACTIVITY", "16:15"],
    ["Christmas market", "ACTIVITY", "18:00"],
    ["Buy wool socks", "SHOPPING", null],
    ["Wander the Englischer Garten", "ACTIVITY", null],
  ];
  await db.item.createMany({
    data: plan.map(([title, category, startTime], sortOrder) => ({
      tripId,
      stopId,
      title,
      category,
      date,
      startTime,
      sortOrder,
    })),
  });
}

async function main() {
  integrationDatabaseUrl(process.env);
  process.env.STORAGE_DRIVER = "local";

  const email = process.argv[2]?.trim();
  if (!email) throw new Error("Usage: npm run db:seed:wrapped -- <a local Traveller's email>");
  const sam = await db.user.findUnique({ where: { email } });
  if (!sam) throw new Error(`No local Traveller has the email ${email}.`);

  const [alex, jo] = await Promise.all(
    ["Alex", "Jo", "Kit"].map((name) => {
      const address = `${name.toLowerCase()}@wrapped.example.test`;
      return db.user.upsert({ where: { email: address }, update: {}, create: { email: address, name } });
    }),
  );
  if ([alex.id, jo.id].includes(sam.id)) throw new Error("Pick a Traveller other than the seed's own Alex and Jo.");

  const specs = trips(sam, alex, jo);
  await removeEarlier(specs.map((s) => s.name));

  const endDate = addDays(todayISO(), -3);
  for (const spec of specs) {
    const trip = await createTrip(spec, endDate);
    console.log(`${spec.name}: /trips/${trip.slug}/wrapped`);
    if (spec.name === "Wrapped: full") {
      await addMunichDay(trip.id, trip.stopIds.get("Munich")!, trip.date(10));
      await db.shareLink.create({
        data: { tripId: trip.id, token: SHARE_TOKEN, label: "Mum & Dad", includeJournal: true },
      });
      console.log(`Share link "Mum & Dad": /share/${SHARE_TOKEN}/wrapped`);
    }
  }
}

main()
  .then(() => db.$disconnect())
  .catch(async (err) => {
    console.error(err instanceof Error ? err.message : err);
    await db.$disconnect();
    process.exit(1);
  });
