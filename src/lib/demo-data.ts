import type { FlavourId } from "./flavours";
import type { Cafe, Coffee, Drink, Profile } from "./types";

/** Belongs to Nadia, who is not a friend yet. It keeps working however old the demo is. */
export const SAMPLE_INVITE_CODE = "7d41c0a9e25b4f3682d9b16ea0c35f78";

export interface DemoCafe extends Cafe {
  createdBy: string;
}

export interface DemoData {
  me: Profile;
  friends: Profile[];
  cafes: DemoCafe[];
  coffees: Coffee[];
  /** What becomes visible once her invite is accepted. */
  invite: { code: string; inviter: Profile; cafes: DemoCafe[]; coffees: Coffee[] };
}

const PEOPLE = {
  jess: { id: "00000000-0000-4000-8000-000000000001", name: "Jess Harding" },
  priya: { id: "00000000-0000-4000-8000-000000000002", name: "Priya Nair" },
  tom: { id: "00000000-0000-4000-8000-000000000003", name: "Tom Ellery" },
  owen: { id: "00000000-0000-4000-8000-000000000004", name: "Owen Pugh" },
  marcin: { id: "00000000-0000-4000-8000-000000000005", name: "Marcin Zielak" },
  isla: { id: "00000000-0000-4000-8000-000000000006", name: "Isla Brennan" },
  nadia: { id: "00000000-0000-4000-8000-000000000007", name: "Nadia Rahman" },
} satisfies Record<string, Profile>;
type Person = keyof typeof PEOPLE;

interface CafeSeed {
  addedBy: Person;
  /** Rows with the same place are the same café, added by two people. Null means added by hand. */
  place: string | null;
  name: string;
  street: string;
  at: readonly [lat: number, lng: number];
}

// The streets are real Bristol streets. The cafés are invented, and their references are not OpenStreetMap ones,
// so no real business is given a review it never had.
const CAFES = {
  tidewheel: {
    addedBy: "jess",
    place: "tidewheel",
    name: "Tidewheel",
    street: "Gaol Ferry Steps",
    at: [51.4465454, -2.5992839],
  },
  lamplight: {
    addedBy: "jess",
    place: "lamplight",
    name: "Lamplight & Rye",
    street: "Gloucester Road",
    at: [51.4748018, -2.5914022],
  },
  lamplightPriya: {
    addedBy: "priya",
    place: "lamplight",
    name: "Lamplight and Rye",
    street: "Gloucester Road",
    at: [51.4748018, -2.5914022],
  },
  fourpenny: {
    addedBy: "jess",
    place: "fourpenny",
    name: "Fourpenny Bun",
    street: "North Street",
    at: [51.4402362, -2.6074205],
  },
  mabel: {
    addedBy: "priya",
    place: "mabel",
    name: "The Upstairs Room at Mabel Finch's Place",
    street: "Christmas Steps",
    at: [51.4560882, -2.5966552],
  },
  oddSocks: {
    addedBy: "marcin",
    place: "odd-socks",
    name: "Odd Socks Coffee",
    street: "Stokes Croft",
    at: [51.4628009, -2.5899548],
  },
  quietKettle: {
    addedBy: "marcin",
    place: "quiet-kettle",
    name: "Quiet Kettle",
    street: "Cotham Hill",
    at: [51.4633954, -2.6072935],
  },
  blueLedger: {
    addedBy: "tom",
    place: "blue-ledger",
    name: "Blue Ledger",
    street: "Corn Street",
    at: [51.4543086, -2.5945867],
  },
  pennyAlder: {
    addedBy: "priya",
    place: "penny-alder",
    name: "Penny Alder",
    street: "St Marks Road",
    at: [51.4666915, -2.5656038],
  },
  marrow: {
    addedBy: "tom",
    place: "marrow",
    name: "Marrow & Moth",
    street: "Whiteladies Road",
    at: [51.4620389, -2.6086887],
  },
  secondSaucer: {
    addedBy: "marcin",
    place: "second-saucer",
    name: "Second Saucer",
    street: "Park Street",
    at: [51.4531987, -2.601088],
  },
  gannet: {
    addedBy: "owen",
    place: "gannet",
    name: "Gannet Coffee",
    street: "Church Road",
    at: [51.4593578, -2.5541945],
  },
  halfmoon: {
    addedBy: "tom",
    place: null,
    name: "Halfmoon Counter",
    street: "East Street",
    at: [51.4427951, -2.595202],
  },
  pictonHatch: {
    addedBy: "nadia",
    place: "picton-hatch",
    name: "Hatch Number Nine",
    street: "Picton Street",
    at: [51.465278, -2.5887473],
  },
} satisfies Record<string, CafeSeed>;
type CafeName = keyof typeof CAFES;

const GO = true;
const ONCE = false;
type CoffeeSeed = readonly [
  who: Person,
  cafe: CafeName,
  daysAgo: number,
  /** Bristol keeps UTC in winter, so this reads as local time or an hour out. */
  time: `${number}:${number}`,
  drink: Drink,
  flavours: readonly FlavourId[],
  goBack: boolean,
  note: string,
];

const COFFEES: readonly CoffeeSeed[] = [
  // Jess: chocolate and nuts, milk most days. She has gone off Blue Ledger.
  ["jess", "tidewheel", 1, "08:35", "Flat white", ["chocolate", "nutty"], GO, "Same as ever, which is the point."],
  ["jess", "tidewheel", 9, "08:40", "Flat white", ["chocolate", "caramel"], GO, ""],
  ["jess", "tidewheel", 23, "10:15", "Cortado", ["nutty", "chocolate"], GO, "They remembered my order. Dangerous."],
  ["jess", "lamplight", 5, "11:20", "Cortado", ["caramel", "nutty"], GO, "Get the seat by the radiator."],
  ["jess", "fourpenny", 13, "14:05", "Latte", ["creamy", "caramel"], GO, "Pudding in a cup. I had a bun as well."],
  [
    "jess",
    "mabel",
    18,
    "15:10",
    "Cappuccino",
    ["chocolate", "creamy"],
    GO,
    "Up two flights of stairs and you have to duck. Worth it.",
  ],
  ["jess", "blueLedger", 7, "13:00", "Espresso", ["smoky", "earthy"], ONCE, "Burnt this time. New machine, maybe?"],
  ["jess", "blueLedger", 41, "12:50", "Espresso", ["chocolate", "smoky"], GO, "Proper strong. Tom was right."],
  [
    "jess",
    "oddSocks",
    29,
    "11:45",
    "Filter",
    ["floral", "tea-like"],
    ONCE,
    "Marcin swears by it. Tasted like warm squash to me.",
  ],
  ["jess", "quietKettle", 34, "16:00", "Filter", ["citrus"], ONCE, "Lovely room, sour coffee."],

  // Priya: nearly the same order as Jess, less patience for sugar.
  [
    "priya",
    "lamplightPriya",
    2,
    "09:10",
    "Flat white",
    ["nutty", "chocolate"],
    GO,
    "Told Jess about this place first.",
  ],
  ["priya", "lamplightPriya", 11, "09:05", "Flat white", ["nutty", "caramel"], GO, ""],
  ["priya", "lamplightPriya", 26, "09:20", "Cortado", ["chocolate", "nutty"], GO, "Quiet before ten, then prams."],
  ["priya", "tidewheel", 6, "12:30", "Flat white", ["chocolate", "nutty"], GO, "Fine, Jess, you win."],
  [
    "priya",
    "mabel",
    18,
    "15:10",
    "Cappuccino",
    ["chocolate", "creamy"],
    GO,
    "Hit my head on the beam. Still going back.",
  ],
  ["priya", "fourpenny", 15, "10:40", "Latte", ["caramel", "creamy"], ONCE, "So sweet my teeth hurt. Jess is wrong."],
  ["priya", "blueLedger", 20, "13:15", "Espresso", ["smoky"], ONCE, "Like licking a bonfire."],
  ["priya", "pennyAlder", 4, "11:00", "Cortado", ["chocolate", "spicy"], GO, "Bit of cinnamon going on. Go with Jess."],
  ["priya", "pennyAlder", 31, "11:30", "Flat white", ["nutty", "chocolate"], GO, ""],
  ["priya", "marrow", 37, "14:45", "Flat white", ["earthy"], ONCE, "Queued twenty minutes for mud."],

  // Tom: the darker the better.
  [
    "tom",
    "blueLedger",
    3,
    "07:50",
    "Espresso",
    ["smoky", "chocolate"],
    GO,
    "Best espresso in town. I will not be argued with.",
  ],
  ["tom", "blueLedger", 16, "07:55", "Espresso", ["smoky", "earthy"], GO, ""],
  ["tom", "tidewheel", 12, "10:00", "Flat white", ["chocolate", "nutty"], GO, "Good for a milky one."],
  [
    "tom",
    "halfmoon",
    8,
    "08:15",
    "Something else",
    ["chocolate", "earthy"],
    GO,
    "Moka pot, four stools, no wifi. Heaven.",
  ],
  ["tom", "marrow", 22, "13:40", "Cortado", ["creamy", "smoky"], GO, "Priya was unlucky here."],
  ["tom", "oddSocks", 25, "12:20", "Filter", ["tea-like"], ONCE, "If I want tea I will order tea."],

  // Owen: fruit first, but he and Jess rate the same rooms.
  [
    "owen",
    "tidewheel",
    10,
    "09:45",
    "Filter",
    ["berry", "chocolate"],
    GO,
    "Ask what is on filter, it is never on the board.",
  ],
  ["owen", "lamplight", 14, "11:10", "Filter", ["berry", "stone-fruit"], GO, "Like jam on toast."],
  ["owen", "quietKettle", 19, "15:30", "Filter", ["citrus", "floral"], ONCE, "Mostly lemon. Nice chairs though."],
  ["owen", "gannet", 5, "10:25", "Cold brew", ["berry", "chocolate"], GO, "Cold brew in December, no regrets."],
  ["owen", "gannet", 28, "10:30", "Filter", ["stone-fruit", "caramel"], GO, ""],

  // Marcin: light, floral and cross about milk.
  ["marcin", "oddSocks", 2, "14:20", "Filter", ["floral", "tea-like"], GO, "Smelled like my gran's garden."],
  ["marcin", "oddSocks", 17, "14:10", "Filter", ["floral", "citrus"], GO, "Told them Jess said squash. They laughed."],
  ["marcin", "oddSocks", 33, "14:30", "Filter", ["tea-like", "stone-fruit"], GO, ""],
  [
    "marcin",
    "quietKettle",
    9,
    "10:50",
    "Filter",
    ["citrus", "floral"],
    GO,
    "Jess calls it sour. It is called acidity.",
  ],
  ["marcin", "tidewheel", 24, "09:30", "Cortado", ["chocolate", "nutty"], ONCE, "A melted brownie. I wanted a coffee."],
  [
    "marcin",
    "secondSaucer",
    6,
    "16:10",
    "Filter",
    ["citrus", "berry"],
    GO,
    "Three filters on, all of them interesting.",
  ],
  ["marcin", "pennyAlder", 21, "12:00", "Flat white", ["chocolate"], ONCE, "Too much milk, too much everything."],

  // Isla has only just joined.
  ["isla", "gannet", 3, "13:25", "Latte", ["creamy", "caramel"], GO, "Dog friendly, and they gave Biscuit a biscuit."],
  ["isla", "tidewheel", 8, "17:00", "Latte", ["creamy", "nutty"], GO, ""],
];

const NADIA_COFFEES: readonly CoffeeSeed[] = [
  [
    "nadia",
    "pictonHatch",
    4,
    "08:20",
    "Flat white",
    ["caramel", "nutty"],
    GO,
    "A hole in a wall and the best milk going.",
  ],
  ["nadia", "pictonHatch", 12, "08:25", "Flat white", ["caramel", "chocolate"], GO, ""],
  ["nadia", "tidewheel", 16, "11:05", "Cappuccino", ["chocolate", "nutty"], GO, "Get there before the buggies do."],
  ["nadia", "fourpenny", 27, "15:45", "Latte", ["creamy", "caramel"], GO, "Shared a bun. Regretted sharing."],
];

const CAFE_NAMES = Object.keys(CAFES) as CafeName[];

function demoId(kind: 1 | 2 | 3, index: number): string {
  return `00000000-0000-4000-8${kind}00-${String(index + 1).padStart(12, "0")}`;
}

function buildCafe(name: CafeName): DemoCafe {
  const seed: CafeSeed = CAFES[name];
  return {
    id: demoId(1, CAFE_NAMES.indexOf(name)),
    placeRef: seed.place === null ? null : `demo:${seed.place}`,
    name: seed.name,
    address: `${seed.street}, Bristol`,
    lat: seed.at[0],
    lng: seed.at[1],
    createdBy: PEOPLE[seed.addedBy].id,
  };
}

function buildCoffees(seeds: readonly CoffeeSeed[], idKind: 2 | 3, start: Date): Coffee[] {
  return seeds.map(([who, cafe, daysAgo, time, drink, flavours, goBack, note], index) => {
    const day = new Date(start.getTime() - daysAgo * 86_400_000).toISOString().slice(0, 10);
    return {
      id: demoId(idKind, index),
      userId: PEOPLE[who].id,
      cafeId: demoId(1, CAFE_NAMES.indexOf(cafe)),
      drink,
      flavours: [...flavours],
      goBack,
      note,
      photoUrl: null,
      hadAt: `${day}T${time}:00.000Z`,
    };
  });
}

/** The same start date always gives the same data. Every coffee is on an earlier day. */
export function buildDemoData(start: Date): DemoData {
  const { jess, nadia, ...friends } = PEOPLE;
  const nadiasCafes = new Set(NADIA_COFFEES.map(([, cafe]) => cafe));
  const cafes = CAFE_NAMES.map(buildCafe);
  return {
    me: { ...jess },
    friends: Object.values(friends).map((friend) => ({ ...friend })),
    cafes: cafes.filter((cafe) => cafe.createdBy !== nadia.id),
    coffees: buildCoffees(COFFEES, 2, start),
    invite: {
      code: SAMPLE_INVITE_CODE,
      inviter: { ...nadia },
      // After an account is deleted, the cafés she shares with everyone else are no longer stored.
      cafes: CAFE_NAMES.filter((name) => nadiasCafes.has(name)).map(buildCafe),
      coffees: buildCoffees(NADIA_COFFEES, 3, start),
    },
  };
}
