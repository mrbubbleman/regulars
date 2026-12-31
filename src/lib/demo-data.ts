import type { FlavourId } from "./flavours";
import type { Cafe, Coffee, Comment, Drink, Like, Profile, Ranking, Verdict, Want } from "./types";

/** From Nadia, whom Jess does not follow yet. It keeps working however old the demo is. */
export const SAMPLE_INVITE_CODE = "7d41c0a9e25b4f3682d9b16ea0c35f78";

export interface DemoCafe extends Cafe {
  /** Null once the person who added it has deleted their account. */
  createdBy: string | null;
}

export const FOLLOW_STATES = ["pending", "open", "approved"] as const;

/**
 * One way. An open follow was never approved, because the account is public, and brings only what a public page
 * shows. An approved one came from an accepted request or an invite, and brings everything.
 */
export interface DemoFollow {
  from: string;
  to: string;
  state: (typeof FOLLOW_STATES)[number];
}

export type DemoComment = Omit<Comment, "author"> & { authorId: string };

export interface DemoInvite {
  code: string;
  inviterId: string;
  expiresAt: string;
}

/** What a server would hold: everyone's rows, whoever may see them. */
export interface DemoData {
  myId: string;
  people: Profile[];
  cafes: DemoCafe[];
  coffees: Coffee[];
  rankings: Ranking[];
  follows: DemoFollow[];
  wants: Want[];
  likes: Like[];
  comments: DemoComment[];
  invites: DemoInvite[];
}

function person(
  number: number,
  name: string,
  username: string,
  visibility: Profile["visibility"],
  homeCity: string | null = "Bristol",
): Profile {
  return { id: `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`, name, username, homeCity, visibility };
}

const PEOPLE = {
  jess: person(1, "Jess Harding", "jessharding", "private"),
  priya: person(2, "Priya Nair", "priya_nair", "private"),
  tom: person(3, "Tom Ellery", "tomellery", "public"),
  owen: person(4, "Owen Pugh", "owenpugh", "public"),
  marcin: person(5, "Marcin Zielak", "marcin_z", "public"),
  isla: person(6, "Isla Brennan", "islabrennan", "private", null),
  nadia: person(7, "Nadia Rahman", "nadiarahman", "private"),
  callum: person(8, "Callum Reid", "callum_reid", "public"),
  grace: person(9, "Grace Adeyemi", "grace_adeyemi", "private"),
  femi: person(10, "Femi Lawal", "femilawal", "public"),
  beth: person(11, "Beth Rowlands", "bethrowlands", "public", "Bath"),
  gwen: person(12, "Gwen Morris", "gwenmorris", "private", "Bath"),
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
  buttonReed: {
    addedBy: "jess",
    place: "button-reed",
    name: "Button & Reed",
    street: "Chandos Road",
    at: [51.4678132, -2.6058474],
  },
  thirdUmbrella: {
    addedBy: "owen",
    place: "third-umbrella",
    name: "Third Umbrella",
    street: "Old Market Street",
    at: [51.4555674, -2.584793],
  },
  saltPigeon: {
    addedBy: "tom",
    place: "salt-pigeon",
    name: "Salt Pigeon",
    street: "Mina Road",
    at: [51.4670364, -2.5739852],
  },
  tinMagpie: {
    addedBy: "femi",
    place: "tin-magpie",
    name: "Tin Magpie",
    street: "Welsh Back",
    at: [51.4536036, -2.5923308],
  },
  lastLanding: {
    addedBy: "beth",
    place: "last-landing",
    name: "The Last Landing",
    street: "Princess Victoria Street",
    at: [51.454573, -2.6202069],
  },
  // Added by hand on a public account, so it must never reach anyone who does not follow him.
  callumsShed: {
    addedBy: "callum",
    place: null,
    name: "Callum's shed",
    street: "Wells Road",
    at: [51.4419787, -2.5779753],
  },
} satisfies Record<string, CafeSeed>;
type CafeName = keyof typeof CAFES;

type CoffeeSeed = readonly [
  who: Person,
  cafe: CafeName,
  daysAgo: number,
  /** Bristol keeps UTC in winter, so this reads as local time or an hour out. */
  time: `${number}:${number}`,
  drink: Drink,
  flavours: readonly FlavourId[],
  verdict: Verdict,
  note: string,
];

const COFFEES: readonly CoffeeSeed[] = [
  // Jess: chocolate and nuts, milk most days. She has gone off Blue Ledger.
  ["jess", "tidewheel", 1, "08:35", "Flat white", ["chocolate", "nutty"], "back", "Same as ever, which is the point."],
  ["jess", "tidewheel", 9, "08:40", "Flat white", ["chocolate", "caramel"], "back", ""],
  ["jess", "tidewheel", 23, "10:15", "Cortado", ["nutty", "chocolate"], "back", "They remembered my order. Dangerous."],
  ["jess", "lamplight", 5, "11:20", "Cortado", ["caramel", "nutty"], "back", "Get the seat by the radiator."],
  ["jess", "fourpenny", 13, "14:05", "Latte", ["creamy", "caramel"], "back", "Pudding in a cup. I had a bun as well."],
  [
    "jess",
    "mabel",
    18,
    "15:10",
    "Cappuccino",
    ["chocolate", "creamy"],
    "back",
    "Up two flights of stairs and you have to duck. Worth it.",
  ],
  ["jess", "blueLedger", 7, "13:00", "Espresso", ["smoky", "earthy"], "once", "Burnt this time. New machine, maybe?"],
  ["jess", "blueLedger", 41, "12:50", "Espresso", ["chocolate", "smoky"], "back", "Proper strong. Tom was right."],
  [
    "jess",
    "oddSocks",
    29,
    "11:45",
    "Filter",
    ["floral", "tea-like"],
    "once",
    "Marcin swears by it. Tasted like warm squash to me.",
  ],
  ["jess", "quietKettle", 34, "16:00", "Filter", ["citrus"], "once", "Lovely room, sour coffee."],
  [
    "jess",
    "buttonReed",
    16,
    "13:40",
    "Latte",
    ["creamy", "nutty"],
    "fine",
    "Perfectly all right. I have forgotten it already.",
  ],
  ["jess", "fourpenny", 39, "14:20", "Latte", ["caramel", "nutty"], "back", "Went for the bun, stayed for the coffee."],
  [
    "jess",
    "lamplight",
    58,
    "11:00",
    "Flat white",
    ["nutty"],
    "back",
    "Priya has been going on about this one. Fair enough.",
  ],

  // Priya: nearly the same order as Jess, less patience for sugar.
  [
    "priya",
    "lamplightPriya",
    2,
    "09:10",
    "Flat white",
    ["nutty", "chocolate"],
    "back",
    "Told Jess about this place first.",
  ],
  ["priya", "lamplightPriya", 11, "09:05", "Flat white", ["nutty", "caramel"], "back", ""],
  ["priya", "lamplightPriya", 26, "09:20", "Cortado", ["chocolate", "nutty"], "back", "Quiet before ten, then prams."],
  ["priya", "tidewheel", 6, "12:30", "Flat white", ["chocolate", "nutty"], "back", "Fine, Jess, you win."],
  [
    "priya",
    "mabel",
    18,
    "15:10",
    "Cappuccino",
    ["chocolate", "creamy"],
    "back",
    "Hit my head on the beam. Still going back.",
  ],
  ["priya", "fourpenny", 15, "10:40", "Latte", ["caramel", "creamy"], "once", "So sweet my teeth hurt. Jess is wrong."],
  ["priya", "blueLedger", 20, "13:15", "Espresso", ["smoky"], "once", "Like licking a bonfire."],
  [
    "priya",
    "pennyAlder",
    4,
    "11:00",
    "Cortado",
    ["chocolate", "spicy"],
    "back",
    "Bit of cinnamon going on. Go with Jess.",
  ],
  ["priya", "pennyAlder", 31, "11:30", "Flat white", ["nutty", "chocolate"], "back", ""],
  ["priya", "marrow", 37, "14:45", "Flat white", ["earthy"], "once", "Queued twenty minutes for mud."],
  ["priya", "buttonReed", 16, "13:40", "Flat white", ["nutty"], "fine", "Jess and I talked more than we drank."],
  [
    "priya",
    "saltPigeon",
    13,
    "10:20",
    "Flat white",
    ["chocolate", "spicy"],
    "back",
    "They do a tiny gingerbread on the side.",
  ],

  // Tom: the darker the better.
  [
    "tom",
    "blueLedger",
    3,
    "07:50",
    "Espresso",
    ["smoky", "chocolate"],
    "back",
    "Best espresso in town. I will not be argued with.",
  ],
  ["tom", "blueLedger", 16, "07:55", "Espresso", ["smoky", "earthy"], "back", ""],
  ["tom", "tidewheel", 12, "10:00", "Flat white", ["chocolate", "nutty"], "fine", "Good for a milky one."],
  [
    "tom",
    "halfmoon",
    8,
    "08:15",
    "Something else",
    ["chocolate", "earthy"],
    "back",
    "Moka pot, four stools, no wifi. Heaven.",
  ],
  ["tom", "marrow", 22, "13:40", "Cortado", ["creamy", "smoky"], "back", "Priya was unlucky here."],
  ["tom", "oddSocks", 25, "12:20", "Filter", ["tea-like"], "once", "If I want tea I will order tea."],
  [
    "tom",
    "saltPigeon",
    5,
    "08:05",
    "Espresso",
    ["chocolate", "earthy"],
    "back",
    "Opens at seven. Nobody talks to you.",
  ],

  // Owen: fruit first, but he and Jess rate the same rooms.
  [
    "owen",
    "tidewheel",
    10,
    "09:45",
    "Filter",
    ["berry", "chocolate"],
    "back",
    "Ask what is on filter, it is never on the board.",
  ],
  ["owen", "lamplight", 14, "11:10", "Filter", ["berry", "stone-fruit"], "back", "Like jam on toast."],
  ["owen", "quietKettle", 19, "15:30", "Filter", ["citrus", "floral"], "fine", "Mostly lemon. Nice chairs though."],
  ["owen", "gannet", 5, "10:25", "Cold brew", ["berry", "chocolate"], "back", "Cold brew in December, no regrets."],
  ["owen", "gannet", 28, "10:30", "Filter", ["stone-fruit", "caramel"], "back", ""],
  [
    "owen",
    "thirdUmbrella",
    3,
    "12:40",
    "Filter",
    ["stone-fruit", "chocolate"],
    "back",
    "Tasted like a chocolate orange, minus the orange.",
  ],
  [
    "owen",
    "secondSaucer",
    23,
    "16:20",
    "Filter",
    ["berry", "citrus"],
    "fine",
    "Two good ones and one that tasted of hot water.",
  ],

  // Marcin: light, floral and cross about milk.
  ["marcin", "oddSocks", 2, "14:20", "Filter", ["floral", "tea-like"], "back", "Smelled like my gran's garden."],
  [
    "marcin",
    "oddSocks",
    17,
    "14:10",
    "Filter",
    ["floral", "citrus"],
    "back",
    "Told them Jess said squash. They laughed.",
  ],
  ["marcin", "oddSocks", 33, "14:30", "Filter", ["tea-like", "stone-fruit"], "back", ""],
  [
    "marcin",
    "quietKettle",
    9,
    "10:50",
    "Filter",
    ["citrus", "floral"],
    "back",
    "Jess calls it sour. It is called acidity.",
  ],
  [
    "marcin",
    "tidewheel",
    24,
    "09:30",
    "Cortado",
    ["chocolate", "nutty"],
    "once",
    "A melted brownie. I wanted a coffee.",
  ],
  [
    "marcin",
    "secondSaucer",
    6,
    "16:10",
    "Filter",
    ["citrus", "berry"],
    "back",
    "Three filters on, all of them interesting.",
  ],
  ["marcin", "pennyAlder", 21, "12:00", "Flat white", ["chocolate"], "once", "Too much milk, too much everything."],
  ["marcin", "lamplight", 12, "15:15", "Filter", ["floral", "nutty"], "back", "The one place Jess and I agree on."],

  // Isla has only just joined.
  [
    "isla",
    "gannet",
    3,
    "13:25",
    "Latte",
    ["creamy", "caramel"],
    "back",
    "Dog friendly, and they gave Biscuit a biscuit.",
  ],
  ["isla", "tidewheel", 8, "17:00", "Latte", ["creamy", "nutty"], "back", ""],

  // Nadia: Jess's kind of cup. Seen once her invite is accepted.
  [
    "nadia",
    "pictonHatch",
    4,
    "08:20",
    "Flat white",
    ["caramel", "nutty"],
    "back",
    "A hole in a wall and the best milk going.",
  ],
  ["nadia", "pictonHatch", 12, "08:25", "Flat white", ["caramel", "chocolate"], "back", ""],
  ["nadia", "tidewheel", 16, "11:05", "Cappuccino", ["chocolate", "nutty"], "back", "Get there before the buggies do."],
  ["nadia", "fourpenny", 27, "15:45", "Latte", ["creamy", "caramel"], "back", "Shared a bun. Regretted sharing."],
  [
    "nadia",
    "lamplight",
    7,
    "10:35",
    "Cortado",
    ["nutty", "caramel"],
    "back",
    "I took the seat by the radiator. Sorry, Jess.",
  ],
  ["nadia", "blueLedger", 20, "13:30", "Flat white", ["smoky"], "once", "Came out smelling of toast."],

  // Femi: goes everywhere once. A public account Jess does not follow.
  ["femi", "tinMagpie", 1, "18:45", "Espresso", ["berry", "caramel"], "back", "Open late, which nobody else manages."],
  ["femi", "tinMagpie", 20, "17:50", "Cortado", ["berry", "chocolate"], "back", "Right on the water. Mind the gulls."],
  [
    "femi",
    "secondSaucer",
    4,
    "12:15",
    "Filter",
    ["citrus", "berry"],
    "back",
    "Asked for a recommendation and got a lecture. Loved it.",
  ],
  ["femi", "oddSocks", 11, "11:35", "Filter", ["floral"], "fine", "Pleasant. A bit like drinking perfume."],
  ["femi", "gannet", 15, "09:55", "Cold brew", ["berry"], "back", ""],
  ["femi", "thirdUmbrella", 22, "14:25", "Filter", ["stone-fruit"], "fine", ""],
  ["femi", "pennyAlder", 26, "10:10", "Cortado", ["spicy", "chocolate"], "back", "Cinnamon in the good way."],
  ["femi", "lamplight", 36, "11:25", "Flat white", ["nutty"], "once", "Lukewarm, and they knew it."],

  // Callum follows Jess, who has not followed him back.
  [
    "callum",
    "callumsShed",
    2,
    "07:40",
    "Espresso",
    ["smoky", "nutty"],
    "back",
    "New grinder. The neighbours have been warned.",
  ],
  ["callum", "blueLedger", 6, "08:10", "Espresso", ["smoky", "earthy"], "back", "Tom's stool was free for once."],
  ["callum", "marrow", 10, "13:05", "Flat white", ["creamy", "earthy"], "fine", ""],
  ["callum", "tidewheel", 14, "09:25", "Flat white", ["chocolate", "nutty"], "back", "Jess was right about this one."],
  ["callum", "saltPigeon", 21, "08:00", "Espresso", ["chocolate", "spicy"], "back", ""],
  ["callum", "fourpenny", 32, "15:00", "Latte", ["caramel"], "once", "I came out needing a glass of water."],

  // Beth lives in Bath, so she is public but not on the Bristol board.
  [
    "beth",
    "lastLanding",
    3,
    "11:50",
    "Flat white",
    ["creamy", "nutty"],
    "back",
    "Sat in the window for an hour and nobody minded.",
  ],
  ["beth", "lastLanding", 30, "12:10", "Cappuccino", ["chocolate", "creamy"], "back", ""],
  ["beth", "tidewheel", 9, "14:00", "Flat white", ["chocolate"], "back", "Worth missing a train for."],
  ["beth", "mabel", 17, "15:20", "Latte", ["creamy"], "fine", "The stairs, though."],
  ["beth", "oddSocks", 24, "12:55", "Filter", ["floral", "citrus"], "once", "Not for me. Lovely people."],
  ["beth", "pennyAlder", 35, "10:45", "Cortado", ["nutty", "spicy"], "back", ""],
];

/** Best first. Each café's verdict is the one from that person's latest coffee there. */
const RANKED: Partial<Record<Person, readonly CafeName[]>> = {
  jess: ["tidewheel", "mabel", "lamplight", "fourpenny", "buttonReed", "quietKettle", "oddSocks", "blueLedger"],
  priya: [
    "lamplightPriya",
    "pennyAlder",
    "tidewheel",
    "saltPigeon",
    "mabel",
    "buttonReed",
    "fourpenny",
    "blueLedger",
    "marrow",
  ],
  tom: ["blueLedger", "halfmoon", "saltPigeon", "marrow", "tidewheel", "oddSocks"],
  owen: ["gannet", "thirdUmbrella", "tidewheel", "lamplight", "secondSaucer", "quietKettle"],
  marcin: ["oddSocks", "secondSaucer", "quietKettle", "lamplight", "pennyAlder", "tidewheel"],
  isla: ["gannet", "tidewheel"],
  nadia: ["pictonHatch", "tidewheel", "lamplight", "fourpenny", "blueLedger"],
  femi: ["secondSaucer", "tinMagpie", "gannet", "pennyAlder", "oddSocks", "thirdUmbrella", "lamplight"],
  callum: ["blueLedger", "callumsShed", "saltPigeon", "tidewheel", "marrow", "fourpenny"],
  beth: ["lastLanding", "tidewheel", "pennyAlder", "mabel", "oddSocks"],
};

const FOLLOWING: Partial<Record<Person, readonly Person[]>> = {
  jess: ["priya", "tom", "owen", "marcin", "isla"],
  priya: ["jess", "tom", "isla", "nadia"],
  tom: ["jess", "priya", "owen", "callum"],
  owen: ["jess", "tom", "marcin", "femi"],
  marcin: ["jess", "owen", "femi"],
  isla: ["jess", "priya"],
  nadia: ["priya"],
  callum: ["jess", "tom"],
  femi: ["tom", "marcin", "owen"],
  beth: ["tom", "femi"],
  gwen: ["beth"],
};

type CoffeeRef = readonly [who: Person, cafe: CafeName, daysAgo: number];
type CommentSeed = readonly [on: CoffeeRef, who: Person, daysAgo: number, time: `${number}:${number}`, text: string];

const COMMENTS: readonly CommentSeed[] = [
  [["jess", "tidewheel", 1], "tom", 1, "09:10", "You could at least try the espresso."],
  [["jess", "tidewheel", 1], "jess", 1, "09:25", "I could. I won't."],
  [["jess", "blueLedger", 7], "tom", 7, "13:20", "Take that back."],
  [["jess", "blueLedger", 7], "priya", 7, "18:05", "She is right and you know it."],
  [["jess", "blueLedger", 7], "callum", 6, "08:30", "I was in the morning after and mine was spot on."],
  [["jess", "oddSocks", 29], "marcin", 29, "12:30", "Squash. I am telling them you said that."],
  [["priya", "lamplightPriya", 2], "jess", 2, "10:00", "You did not. I told you."],
  [["priya", "pennyAlder", 4], "jess", 4, "12:15", "Saturday?"],
  [["priya", "pennyAlder", 4], "priya", 4, "12:40", "Saturday. You're getting the pastries."],
  [["priya", "fourpenny", 15], "jess", 15, "11:10", "It is a pudding. That is the whole idea."],
  [["tom", "blueLedger", 3], "marcin", 3, "09:00", "I will argue with you."],
  [["tom", "blueLedger", 3], "femi", 3, "19:30", "Second best. Try the one on Welsh Back."],
  [["owen", "gannet", 5], "isla", 5, "13:00", "Biscuit says hello. She had her eye on your scarf."],
  [["marcin", "oddSocks", 2], "owen", 2, "16:45", "Was that the Ethiopian? I missed it by a day."],
  [["isla", "gannet", 3], "jess", 3, "14:10", "I need a photo of Biscuit with the biscuit."],
];

const LIKES: readonly (readonly [on: CoffeeRef, by: readonly Person[]])[] = [
  [
    ["jess", "tidewheel", 1],
    ["priya", "isla"],
  ],
  [["jess", "lamplight", 5], ["priya"]],
  [
    ["jess", "mabel", 18],
    ["priya", "tom", "callum"],
  ],
  [["priya", "lamplightPriya", 2], ["jess"]],
  [
    ["priya", "pennyAlder", 4],
    ["jess", "isla", "nadia"],
  ],
  [["priya", "saltPigeon", 13], ["tom"]],
  [
    ["tom", "blueLedger", 3],
    ["callum", "owen"],
  ],
  [
    ["tom", "halfmoon", 8],
    ["priya", "callum"],
  ],
  [
    ["owen", "gannet", 5],
    ["jess", "femi", "marcin", "tom"],
  ],
  [
    ["marcin", "oddSocks", 2],
    ["owen", "femi"],
  ],
  [
    ["isla", "gannet", 3],
    ["jess", "priya"],
  ],
];

const WANTS: readonly (readonly [cafe: CafeName, daysAgo: number, time: `${number}:${number}`])[] = [
  ["pennyAlder", 4, "12:10"],
  ["gannet", 6, "20:15"],
];

const CAFE_NAMES = Object.keys(CAFES) as CafeName[];

function demoId(kind: 1 | 2 | 4, index: number): string {
  return `00000000-0000-4000-8${kind}00-${String(index + 1).padStart(12, "0")}`;
}

function cafeId(name: CafeName): string {
  return demoId(1, CAFE_NAMES.indexOf(name));
}

function coffeeId([who, cafe, daysAgo]: CoffeeRef): string {
  const index = COFFEES.findIndex((seed) => seed[0] === who && seed[1] === cafe && seed[2] === daysAgo);
  if (index === -1) throw new Error(`No sample coffee by ${who} at ${cafe} ${daysAgo} days ago.`);
  return demoId(2, index);
}

function buildCafe(name: CafeName): DemoCafe {
  const seed: CafeSeed = CAFES[name];
  return {
    id: cafeId(name),
    placeRef: seed.place === null ? null : `demo:${seed.place}`,
    name: seed.name,
    address: `${seed.street}, Bristol`,
    lat: seed.at[0],
    lng: seed.at[1],
    createdBy: PEOPLE[seed.addedBy].id,
  };
}

function buildRankings(who: Person, names: readonly CafeName[]): Ranking[] {
  const counts: Record<Verdict, number> = { back: 0, fine: 0, once: 0 };
  return names.flatMap((name) => {
    // The latest coffee has the fewest days ago.
    const visits = COFFEES.filter((seed) => seed[0] === who && seed[1] === name).toSorted((a, b) => a[2] - b[2]);
    const verdict = visits[0]?.[6];
    if (!verdict) return [];
    const position = counts[verdict];
    counts[verdict] += 1;
    return [{ userId: PEOPLE[who].id, cafeId: cafeId(name), verdict, position }];
  });
}

/** The same start date always gives the same data. Everything happened on an earlier day. */
export function buildDemoData(start: Date): DemoData {
  const at = (daysAgo: number, time: string) =>
    `${new Date(start.getTime() - daysAgo * 86_400_000).toISOString().slice(0, 10)}T${time}:00.000Z`;
  const names = Object.keys(PEOPLE) as Person[];

  return {
    myId: PEOPLE.jess.id,
    people: names.map((name) => ({ ...PEOPLE[name] })),
    cafes: CAFE_NAMES.map(buildCafe),
    coffees: COFFEES.map(([who, cafe, daysAgo, time, drink, flavours, verdict, note], index) => ({
      id: demoId(2, index),
      userId: PEOPLE[who].id,
      cafeId: cafeId(cafe),
      drink,
      flavours: [...flavours],
      verdict,
      note,
      photoUrl: null,
      hadAt: at(daysAgo, time),
    })),
    rankings: names.flatMap((name) => buildRankings(name, RANKED[name] ?? [])),
    follows: [
      ...names.flatMap((from) =>
        (FOLLOWING[from] ?? []).map((to) => ({ from: PEOPLE[from].id, to: PEOPLE[to].id, state: "approved" as const })),
      ),
      { from: PEOPLE.grace.id, to: PEOPLE.jess.id, state: "pending" },
    ],
    wants: WANTS.map(([cafe, daysAgo, time]) => ({ cafeId: cafeId(cafe), addedAt: at(daysAgo, time) })),
    likes: LIKES.flatMap(([on, by]) => by.map((name) => ({ coffeeId: coffeeId(on), userId: PEOPLE[name].id }))),
    comments: COMMENTS.map(([on, who, daysAgo, time, text], index) => ({
      id: demoId(4, index),
      coffeeId: coffeeId(on),
      authorId: PEOPLE[who].id,
      text,
      createdAt: at(daysAgo, time),
    })),
    invites: [{ code: SAMPLE_INVITE_CODE, inviterId: PEOPLE.nadia.id, expiresAt: "9999-12-31T00:00:00.000Z" }],
  };
}
