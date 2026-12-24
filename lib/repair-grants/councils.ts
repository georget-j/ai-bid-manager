// Which region an English council is in, by the name the Office for National
// Statistics gives it. The Heritage Fund's list names the council a project is in,
// not the region, and roofers pick regions. Other nations are told by the code.

const COUNCILS: Record<string, string> = {
  "North East England":
    "County Durham,Durham,Darlington,Gateshead,Hartlepool,Middlesbrough,Newcastle upon Tyne,North Tyneside,Northumberland,Redcar and Cleveland,South Tyneside,Stockton-on-Tees,Sunderland",
  "North West England":
    "Allerdale,Barrow-in-Furness,Blackburn with Darwen,Blackpool,Bolton,Burnley,Bury,Carlisle,Cheshire East,Cheshire West and Chester,Chorley,Copeland,Cumberland,Cumbria,Eden,Fylde,Halton,Hyndburn,Knowsley,Lancashire,Lancaster,Liverpool,Manchester,Oldham,Pendle,Preston,Ribble Valley,Rochdale,Rossendale,Salford,Sefton,South Lakeland,South Ribble,St. Helens,Stockport,Tameside,Trafford,Warrington,West Lancashire,Westmorland and Furness,Wigan,Wirral,Wyre",
  "Yorkshire and the Humber":
    "Barnsley,Bradford,Calderdale,Craven,Doncaster,East Riding of Yorkshire,Hambleton,Harrogate,Kingston upon Hull,Kirklees,Leeds,North East Lincolnshire,North Lincolnshire,North Yorkshire,Richmondshire,Rotherham,Ryedale,Scarborough,Selby,Sheffield,Wakefield,York",
  "East Midlands":
    "Amber Valley,Ashfield,Bassetlaw,Blaby,Bolsover,Boston,Broxtowe,Charnwood,Chesterfield,Derby,Derbyshire,Derbyshire Dales,East Lindsey,Erewash,Gedling,Harborough,High Peak,Hinckley and Bosworth,Leicester,Leicestershire,Lincoln,Lincolnshire,Mansfield,Melton,Newark and Sherwood,North East Derbyshire,North Kesteven,North Northamptonshire,North West Leicestershire,Northamptonshire,Nottingham,Nottinghamshire,Oadby and Wigston,Rushcliffe,Rutland,South Derbyshire,South Holland,South Kesteven,West Lindsey,West Northamptonshire",
  "West Midlands":
    "Birmingham,Bromsgrove,Cannock Chase,Coventry,Dudley,East Staffordshire,Herefordshire,Lichfield,Malvern Hills,Newcastle-under-Lyme,North Warwickshire,Nuneaton and Bedworth,Redditch,Rugby,Sandwell,Shropshire,Solihull,South Staffordshire,Stafford,Staffordshire,Staffordshire Moorlands,Stoke-on-Trent,Stratford-on-Avon,Tamworth,Telford and Wrekin,Walsall,Warwick,Warwickshire,Wolverhampton,Worcester,Worcestershire,Wychavon,Wyre Forest",
  "East of England":
    "Babergh,Basildon,Bedford,Braintree,Breckland,Brentwood,Broadland,Broxbourne,Cambridge,Cambridgeshire,Castle Point,Central Bedfordshire,Chelmsford,Colchester,Dacorum,East Cambridgeshire,East Hertfordshire,East Suffolk,Epping Forest,Essex,Fenland,Great Yarmouth,Harlow,Hertfordshire,Hertsmere,Huntingdonshire,Ipswich,King's Lynn and West Norfolk,Luton,Maldon,Mid Suffolk,Norfolk,North Hertfordshire,North Norfolk,Norwich,Peterborough,Rochford,South Cambridgeshire,South Norfolk,Southend-on-Sea,St Albans,Stevenage,Suffolk,Tendring,Three Rivers,Thurrock,Uttlesford,Watford,Welwyn Hatfield,West Suffolk",
  London:
    "Barking and Dagenham,Barnet,Bexley,Brent,Bromley,Camden,City of London,Croydon,Ealing,Enfield,Greater London,Greenwich,Hackney,Hammersmith and Fulham,Haringey,Harrow,Havering,Hillingdon,Hounslow,Islington,Kensington and Chelsea,Kingston upon Thames,Lambeth,Lewisham,Merton,Newham,Redbridge,Richmond upon Thames,Southwark,Sutton,Tower Hamlets,Waltham Forest,Wandsworth,Westminster",
  "South East England":
    "Adur,Arun,Ashford,Basingstoke and Deane,Bracknell Forest,Brighton and Hove,Buckinghamshire,Canterbury,Cherwell,Chichester,Crawley,Dartford,Dover,East Hampshire,East Sussex,Eastbourne,Eastleigh,Elmbridge,Epsom and Ewell,Fareham,Folkestone and Hythe,Gosport,Gravesham,Guildford,Hampshire,Hart,Hastings,Havant,Horsham,Isle of Wight,Kent,Lewes,Maidstone,Medway,Mid Sussex,Milton Keynes,Mole Valley,New Forest,Oxford,Oxfordshire,Portsmouth,Reading,Reigate and Banstead,Rother,Runnymede,Rushmoor,Sevenoaks,Slough,South Oxfordshire,Southampton,Spelthorne,Surrey,Surrey Heath,Swale,Tandridge,Test Valley,Thanet,Tonbridge and Malling,Tunbridge Wells,Vale of White Horse,Waverley,Wealden,West Berkshire,West Oxfordshire,West Sussex,Winchester,Windsor and Maidenhead,Woking,Wokingham,Worthing",
  "South West England":
    "Bath and North East Somerset,Bournemouth Christchurch and Poole,Bristol,Cheltenham,Cornwall,Cotswold,Devon,Dorset,East Devon,Exeter,Forest of Dean,Gloucester,Gloucestershire,Isles of Scilly,Mendip,Mid Devon,North Devon,North Somerset,Plymouth,Sedgemoor,Somerset,Somerset West and Taunton,South Gloucestershire,South Hams,South Somerset,Stroud,Swindon,Teignbridge,Tewkesbury,Torbay,Torridge,West Devon,Wiltshire",
};

/** "Bristol, City of", "City of Bristol" and "St. Helens" each as one spelling. */
function plain(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/,? (city|county|london borough|royal borough) of$/, "")
    .replace(/^(city|county|london borough|royal borough) of (?!london)/, "")
    .replace(/ (council|district|borough|city council)$/, "")
    .replace(/[^a-z]+/g, " ")
    .trim();
}

const REGION_OF = new Map(
  Object.entries(COUNCILS).flatMap(([region, names]) =>
    names.split(",").map((name) => [plain(name), region] as const),
  ),
);

const NATIONS: Record<string, string> = {
  S: "Scotland",
  W: "Wales",
  N: "Northern Ireland",
};

/** The region, as offered on the profile. Null when we don't know the council. */
export function regionOfCouncil(name: string, code = ""): string | null {
  return NATIONS[code[0]] ?? REGION_OF.get(plain(name)) ?? null;
}
