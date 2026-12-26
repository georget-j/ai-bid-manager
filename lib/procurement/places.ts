// Where a tender is, in words people use. Buyers publish places as statistics
// codes ("UKG13"), region names, counties, or just a town, and a roofer types or
// picks "West Midlands". Everything that compares or shows a place goes through
// this file. The stored value stays as the source gave it.
//
// Codes are three-level: UKG is a region, UKG1 part of it, UKG13 a county or
// city. We name the first two levels. Newer notices write TL instead of UK.

import { mentionsTerm } from "./terms";

interface Area {
  /** The part of the region, as shown. */
  name: string;
  /** Other places in it that people may type. */
  also?: string[];
}

interface Region {
  /** As offered on the profile and alert pages (UK_REGIONS). */
  name: string;
  letter: string;
  country: "England" | "Scotland" | "Wales" | "Northern Ireland";
  areas: Record<string, Area>;
  /** Other names for the whole region. */
  also: string[];
  /** Places in it, where the areas don't list them. */
  towns?: string[];
  postcodes: string;
}

const REGIONS: Region[] = [
  {
    name: "North East England",
    letter: "C",
    country: "England",
    also: ["North East (England)"],
    areas: {
      "1": {
        name: "Tees Valley and Durham",
        also: [
          "Durham",
          "Middlesbrough",
          "Darlington",
          "Hartlepool",
          "Stockton",
        ],
      },
      "2": {
        name: "Northumberland and Tyne and Wear",
        also: [
          "Northumberland",
          "Tyneside",
          "Newcastle upon Tyne",
          "Sunderland",
          "Gateshead",
        ],
      },
    },
    postcodes: "NE SR DH DL TS",
  },
  {
    name: "North West England",
    letter: "D",
    country: "England",
    also: ["North West (England)"],
    areas: {
      "1": { name: "Cumbria", also: ["Carlisle"] },
      "3": {
        name: "Greater Manchester",
        also: [
          "Manchester",
          "Salford",
          "Bolton",
          "Wigan",
          "Oldham",
          "Rochdale",
          "Stockport",
        ],
      },
      "4": {
        name: "Lancashire",
        also: ["Blackburn", "Blackpool", "Preston", "Burnley"],
      },
      "6": { name: "Cheshire", also: ["Warrington", "Chester", "Halton"] },
      "7": {
        name: "Merseyside",
        also: ["Liverpool", "Wirral", "Sefton", "Knowsley", "St Helens"],
      },
    },
    postcodes: "CA LA PR BB FY L WN BL M OL SK WA CW CH",
  },
  {
    name: "Yorkshire and the Humber",
    letter: "E",
    country: "England",
    also: ["Yorkshire and The Humber", "Yorkshire"],
    areas: {
      "1": {
        name: "East Yorkshire and Northern Lincolnshire",
        also: [
          "Kingston upon Hull",
          "East Riding",
          "North Lincolnshire",
          "Grimsby",
        ],
      },
      "2": {
        name: "North Yorkshire",
        also: ["York", "Harrogate", "Scarborough"],
      },
      "3": {
        name: "South Yorkshire",
        also: ["Sheffield", "Barnsley", "Doncaster", "Rotherham"],
      },
      "4": {
        name: "West Yorkshire",
        also: [
          "Leeds",
          "Bradford",
          "Wakefield",
          "Calderdale",
          "Kirklees",
          "Huddersfield",
          "Halifax",
        ],
      },
    },
    postcodes: "YO HU HG LS BD HX HD WF S DN",
  },
  {
    name: "East Midlands",
    letter: "F",
    country: "England",
    also: ["East Midlands (England)"],
    areas: {
      "1": {
        name: "Derbyshire and Nottinghamshire",
        also: [
          "Derby",
          "Derbyshire",
          "Nottingham",
          "Nottinghamshire",
          "Mansfield",
        ],
      },
      "2": {
        name: "Leicestershire, Rutland and Northamptonshire",
        also: [
          "Leicester",
          "Leicestershire",
          "Rutland",
          "Northampton",
          "Northamptonshire",
        ],
      },
      "3": { name: "Lincolnshire", also: ["Lincoln", "Boston"] },
    },
    postcodes: "DE NG LN LE NN",
  },
  {
    name: "West Midlands",
    letter: "G",
    country: "England",
    also: ["West Midlands (England)"],
    areas: {
      "1": {
        name: "Herefordshire, Worcestershire and Warwickshire",
        also: [
          "Hereford",
          "Herefordshire",
          "Worcester",
          "Worcestershire",
          "Warwick",
          "Warwickshire",
          "Rugby",
        ],
      },
      "2": {
        name: "Shropshire and Staffordshire",
        also: ["Shropshire", "Staffordshire", "Stoke-on-Trent", "Telford"],
      },
      "3": {
        name: "Birmingham, Coventry and the Black Country",
        also: [
          "Birmingham",
          "Coventry",
          "Wolverhampton",
          "Dudley",
          "Solihull",
          "Walsall",
          "Sandwell",
        ],
      },
    },
    postcodes: "B CV WV WS DY ST TF WR HR SY",
  },
  {
    name: "East of England",
    letter: "H",
    country: "England",
    also: [],
    towns: ["East Anglia"],
    areas: {
      "1": {
        name: "Norfolk, Suffolk and Cambridgeshire",
        also: [
          "Norfolk",
          "Norwich",
          "Suffolk",
          "Ipswich",
          "Cambridge",
          "Cambridgeshire",
          "Peterborough",
        ],
      },
      "2": {
        name: "Bedfordshire and Hertfordshire",
        also: ["Bedford", "Bedfordshire", "Luton", "Hertfordshire", "Watford"],
      },
      "3": {
        name: "Essex",
        also: ["Southend", "Thurrock", "Chelmsford", "Colchester", "Basildon"],
      },
    },
    postcodes: "AL CB CM CO IP LU NR PE SG SS WD",
  },
  {
    name: "London",
    letter: "I",
    country: "England",
    also: ["Greater London"],
    towns: (
      "Barking,Barnet,Bexley,Brent,Bromley,Camden,Croydon,Ealing,Enfield," +
      "Greenwich,Hackney,Hammersmith,Haringey,Harrow,Havering,Hillingdon,Hounslow,Islington," +
      "Kensington,Kingston upon Thames,Lambeth,Lewisham,Merton,Newham,Redbridge," +
      "Richmond upon Thames,Southwark,Sutton,Tower Hamlets,Waltham Forest,Wandsworth,Westminster"
    ).split(","),
    areas: {},
    postcodes: "E EC N NW SE SW W WC BR CR EN HA IG KT RM SM TW UB",
  },
  {
    name: "South East England",
    letter: "J",
    country: "England",
    also: ["South East (England)"],
    areas: {
      "1": {
        name: "Berkshire, Buckinghamshire and Oxfordshire",
        also: [
          "Berkshire",
          "Buckinghamshire",
          "Oxford",
          "Oxfordshire",
          "Milton Keynes",
          "Reading",
          "Slough",
        ],
      },
      "2": {
        name: "Surrey, East Sussex and West Sussex",
        also: ["Surrey", "Sussex", "Brighton and Hove", "Crawley", "Guildford"],
      },
      "3": {
        name: "Hampshire and Isle of Wight",
        also: ["Hampshire", "Southampton", "Portsmouth", "Winchester"],
      },
      "4": { name: "Kent", also: ["Medway", "Maidstone", "Canterbury"] },
    },
    postcodes: "BN CT DA GU HP ME MK OX PO RG RH SL SO TN",
  },
  {
    name: "South West England",
    letter: "K",
    country: "England",
    also: ["South West (England)"],
    areas: {
      "1": {
        name: "Gloucestershire, Wiltshire and Bristol",
        also: [
          "Gloucester",
          "Gloucestershire",
          "Wiltshire",
          "Swindon",
          "Bristol",
          "Bath",
        ],
      },
      "2": {
        name: "Dorset and Somerset",
        also: ["Dorset", "Somerset", "Bournemouth", "Poole", "Taunton"],
      },
      "3": {
        name: "Cornwall and Isles of Scilly",
        also: ["Cornwall", "Truro"],
      },
      "4": { name: "Devon", also: ["Plymouth", "Exeter", "Torbay"] },
    },
    postcodes: "BA BH BS DT EX GL PL SN SP TA TQ TR",
  },
  {
    name: "Wales",
    letter: "L",
    country: "Wales",
    also: [],
    areas: {
      "1": {
        name: "West Wales and the Valleys",
        also: ["Swansea", "Anglesey", "Gwynedd"],
      },
      "2": {
        name: "East Wales",
        also: ["Cardiff", "Newport", "Powys", "Wrexham", "Flintshire"],
      },
    },
    postcodes: "CF LD LL NP SA",
  },
  {
    name: "Scotland",
    letter: "M",
    country: "Scotland",
    also: [],
    areas: {
      "5": {
        name: "North Eastern Scotland",
        also: ["Aberdeen", "Aberdeenshire"],
      },
      "6": {
        name: "Highlands and Islands",
        also: [
          "Highland",
          "Inverness",
          "Orkney",
          "Shetland",
          "Moray",
          "Argyll",
        ],
      },
      "7": {
        name: "Eastern Scotland",
        also: [
          "Edinburgh",
          "Dundee",
          "Fife",
          "Falkirk",
          "Stirling",
          "Perth",
          "Lothian",
        ],
      },
      "8": {
        name: "West Central Scotland",
        also: ["Glasgow", "Renfrewshire", "Inverclyde", "Dunbartonshire"],
      },
      "9": {
        name: "Southern Scotland",
        also: ["Ayrshire", "Lanarkshire", "Dumfries", "Scottish Borders"],
      },
    },
    postcodes: "AB DD DG EH FK G HS IV KA KW KY ML PA PH TD ZE",
  },
  {
    name: "Northern Ireland",
    letter: "N",
    country: "Northern Ireland",
    also: [],
    towns: ["Belfast"],
    areas: {},
    postcodes: "BT",
  },
];

const CODE = /^(?:UK|TL)(?:([C-N])(\d?)[0-9A-Z]{0,2})?$/;
const WHOLE_UK = "Anywhere in the UK";

interface Placed {
  /** Null for a place we can't put in a region. */
  region: Region | null;
  area: Area | null;
  /** The words as published, when it wasn't a code. */
  text: string | null;
  wholeUk: boolean;
}

const lower = (s: string) => s.trim().toLowerCase();

/** Every way of naming a region, or somewhere in it, except by code. */
function namesIn(r: Region): string[] {
  return [
    r.name,
    ...r.also,
    ...(r.towns ?? []),
    ...Object.values(r.areas).flatMap((a) => [a.name, ...(a.also ?? [])]),
  ];
}

function mentions(text: string, name: string): boolean {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(
    `(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`,
    "iu",
  ).test(text);
}

/** "South West", as Contracts Finder writes it. Only when that is all it says,
 * because "North East Lincolnshire" isn't in the North East. */
function regionNamed(text: string): Region | null {
  const want = lower(text);
  return (
    REGIONS.find((r) =>
      [r.name, r.name.replace(/ England$/, ""), ...r.also].some(
        (n) => lower(n) === want,
      ),
    ) ?? null
  );
}

function isWholeUk(text: string): boolean {
  return ["uk", "tl", "united kingdom", "gb", "great britain"].includes(
    lower(text),
  );
}

/** Reads a stored place, which can be a list such as "UKG, UKH12". */
function place(stored: string, sourceName?: string | null): Placed[] {
  const parts = stored
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  const codes = parts.filter((p) => CODE.test(p));
  const placed: Placed[] = codes.map((code) => {
    const [, letter, digit] = CODE.exec(code)!;
    const region = REGIONS.find((r) => r.letter === letter) ?? null;
    return {
      region,
      area: (digit && region?.areas[digit]) || null,
      text: null,
      wholeUk: !letter,
    };
  });
  // Names can hold commas ("Bristol, City of"), so read what's left as one piece.
  const words = parts.filter((p) => !CODE.test(p)).join(", ");
  if (words) {
    const wholeUk = isWholeUk(words);
    const whole = regionNamed(words);
    const named = whole
      ? [whole]
      : REGIONS.filter((r) => namesIn(r).some((n) => mentions(words, n)));
    // Public Contracts Scotland often gives only the buyer's town.
    if (named.length === 0 && sourceName === "public-contracts-scotland") {
      named.push(REGIONS.find((r) => r.name === "Scotland")!);
    }
    if (named.length === 0 || wholeUk) {
      placed.push({ region: null, area: null, text: words, wholeUk });
    }
    for (const region of named) {
      placed.push({ region, area: null, text: words, wholeUk: false });
    }
  }
  return placed;
}

type Place = {
  region: string | null;
  buyer_region?: string | null;
  source_name?: string | null;
};

const placesOf = (t: Place) =>
  place(t.region ?? t.buyer_region ?? "", t.source_name);

const unique = (xs: string[]) => [...new Set(xs)];

/** Some buyers list a dozen counties. Show the regions instead. */
const MAX_LABEL = 60;

/** "NEWCASTLE UPON TYNE" as "Newcastle upon Tyne". */
function calmCase(text: string): string {
  if (text !== text.toUpperCase()) return text;
  return text
    .toLowerCase()
    .replace(/\b(?!(?:upon|on|of|and|the)\b)[a-z]/g, (c) => c.toUpperCase());
}

/** A tender's place in words: "Kent, South East England". Null when not given. */
export function placeLabel(tender: Place): string | null {
  const places = placesOf(tender);
  if (places.length === 0) return null;
  const regions = unique(places.flatMap((p) => p.region?.name ?? []));
  if (regions.length === REGIONS.length || places.some((p) => p.wholeUk)) {
    return WHOLE_UK;
  }
  const words = places.find((p) => p.text)?.text;
  const english = REGIONS.filter((r) => r.country === "England");
  if (
    regions.length === english.length &&
    english.every((r) => regions.includes(r.name))
  ) {
    return "Anywhere in England";
  }
  if (regions.length > 3) return `${regions.length} UK regions`;
  if (words && (words.length <= MAX_LABEL || regions.length === 0)) {
    // Don't repeat a region the buyer already named.
    const known = REGIONS.some(
      (r) =>
        regions.includes(r.name) &&
        [r.name, ...r.also].some((n) => mentions(words, n)),
    );
    const plain = calmCase(words.replace(/ \(England\)/g, ""));
    return known || regions.length !== 1 ? plain : `${plain}, ${regions[0]}`;
  }
  const only = places.length === 1 ? places[0] : null;
  if (only?.area) {
    return only.area.name.includes(only.region!.name)
      ? only.area.name
      : `${only.area.name}, ${only.region!.name}`;
  }
  return regions.join(", ");
}

/**
 * Is the tender in a place the firm picked? Null means it can't be said: the
 * tender gives no place, one we don't know, or the whole UK.
 */
export function isInPlaces(tender: Place, wanted: string[]): boolean | null {
  const places = placesOf(tender);
  if (places.length === 0) return null;
  const hit = places.some((p) =>
    wanted.some((w) => {
      const want = lower(w);
      return (
        (p.region &&
          [p.region.name, p.region.country].some((n) => lower(n) === want)) ||
        (p.text ? mentions(p.text, w.trim()) : false)
      );
    }),
  );
  if (hit) return true;
  return places.some((p) => p.region === null) ? null : false;
}

/** Finds these regions as a whole, their country and the UK. */
function widerThan(regions: Region[]): string | undefined {
  if (regions.length === 0) return undefined;
  const codes = ["(UK|TL)", ...regions.map((r) => `(UK|TL)${r.letter}`)];
  const names = [
    "United Kingdom",
    ...regions.flatMap((r) => [r.name, r.country, ...r.also]),
  ];
  // A code can be one of a list. A name must be all there is, because "Swindon,
  // South West England" is only Swindon.
  const plain = unique(names).map((n) => n.replace(/[()]/g, "\\$&"));
  return `(^|, )(${codes.join("|")})(,|$)|^(${plain.join("|")})$`;
}

/**
 * What to look for in the stored place when someone types `typed`: a region, a
 * county, a city or a postcode. Codes are matched anywhere in it because it can
 * be a list. Work across a whole region, or the whole UK, takes in every place in
 * it, so that is found too.
 */
export function placeSearch(typed: string): {
  terms: string[];
  /** A pattern for the wider areas the place is in. */
  wider?: string;
  /** Also take everything from this source. */
  sourceName?: string;
} {
  const postcodeRegion = regionOfPostcode(typed);
  const want = lower(postcodeRegion ?? typed);
  // A postcode isn't in the stored place, and "L2" is part of Swansea's code.
  const terms = [postcodeRegion ?? typed.trim()];
  const around: Region[] = [];
  let sourceName: string | undefined;
  if (want.length < 3) return { terms };
  for (const r of REGIONS) {
    if (
      lower(r.country) === want ||
      [r.name, ...r.also, ...(r.towns ?? [])].some((n) => mentionsTerm(n, want))
    ) {
      terms.push(`UK${r.letter}`, `TL${r.letter}`, ...namesIn(r));
      if (r.name === "Scotland") sourceName = "public-contracts-scotland";
      around.push(r);
      continue;
    }
    for (const [digit, a] of Object.entries(r.areas)) {
      if ([a.name, ...(a.also ?? [])].some((n) => mentionsTerm(n, want))) {
        terms.push(`UK${r.letter}${digit}`, `TL${r.letter}${digit}`, a.name);
        around.push(r);
      }
    }
  }
  // "Derby" already finds "Derbyshire".
  const short = terms.filter(
    (t, i) =>
      !terms.some(
        (o, j) =>
          lower(t).includes(lower(o)) && (lower(t) !== lower(o) || j < i),
      ),
  );
  return { terms: short, wider: widerThan(around), sourceName };
}

/** The regions of the places a text names. Empty when we don't know any. */
export function regionsNamedIn(text: string): string[] {
  return unique(place(text).flatMap((p) => p.region?.name ?? []));
}

/** The region a UK postcode is in. A few areas cross a border; we take the larger side. */
export function regionOfPostcode(postcode: unknown): string | null {
  if (typeof postcode !== "string") return null;
  const area = /^\s*([A-Z]{1,2})\d/i.exec(postcode)?.[1].toUpperCase();
  if (!area) return null;
  return (
    REGIONS.find((r) => r.postcodes.split(" ").includes(area))?.name ?? null
  );
}

/** True for a value that says no more than the country, which buyers often leave as is. */
export function isWholeCountry(value: string): boolean {
  return isWholeUk(value) || lower(value) === "england";
}

/** The value to store for a UK code or region name. Null for anything else. */
export function ukPlace(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim();
  if (CODE.test(v) || isWholeCountry(v)) return v;
  return regionNamed(v)?.name ?? null;
}
