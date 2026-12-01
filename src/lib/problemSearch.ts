import { BusinessProvider, ServiceCategory } from "../types";

export interface ProblemRule {
  categoryId: string;
  suggestedService: string;
  issueLabel: string;
  keywords: string[];
  phrases: string[];
  secondaryCategoryIds?: string[];
}

export interface ProblemSearchResult {
  query: string;
  recognized: boolean;
  issueLabel: string;
  primaryCategory: ServiceCategory | null;
  secondaryCategories: ServiceCategory[];
  suggestedService: string | null;
  matchedCategoryIds: string[];
  matchedProviders: BusinessProvider[];
  summaryText: string;
}

const PROBLEM_RULES: ProblemRule[] = [
  {
    categoryId: "plumbing",
    issueLabel: "Sewage & Drain Overflow",
    suggestedService: "Unclog Drain & Pipes",
    phrases: [
      "sewage overflowing",
      "sewage is overflowing",
      "overflowing sewage",
      "sewer overflow",
      "blocked drain",
      "drain is blocked",
      "clogged drain",
      "backed up drain",
      "septic overflow",
      "toilet overflowing",
      "blocked toilet"
    ],
    keywords: [
      "sewage",
      "sewer",
      "overflowing",
      "manhole",
      "septic",
      "drain",
      "clogged",
      "blocked",
      "unclog",
      "plumbing",
      "toilet",
      "sink"
    ]
  },
  {
    categoryId: "plumbing",
    issueLabel: "Geyser & Hot Water Repair",
    suggestedService: "Water Heater Leak",
    phrases: [
      "fix my geyser",
      "geyser leaking",
      "geyser is leaking",
      "geyser burst",
      "burst geyser",
      "no hot water",
      "cold water only",
      "water heater",
      "geyser valve",
      "geyser thermostat",
      "geyser element"
    ],
    keywords: ["geyser", "heater", "boiler", "thermostat", "element"],
    secondaryCategoryIds: ["electrical"]
  },
  {
    categoryId: "plumbing",
    issueLabel: "Pipe & Tap Leak Repair",
    suggestedService: "Leaky Sink Repair",
    phrases: [
      "pipes are leaking",
      "pipe is leaking",
      "leaking pipe",
      "leaking pipes",
      "burst pipe",
      "burst pipes",
      "broken pipe",
      "water leak",
      "tap leaking",
      "leaking tap",
      "dripping tap",
      "faucet leak",
      "ceiling leak",
      "flooding bathroom"
    ],
    keywords: [
      "pipe",
      "pipes",
      "leak",
      "leaking",
      "leaks",
      "burst",
      "dripping",
      "tap",
      "faucet",
      "plumber",
      "plumbing",
      "water",
      "flood",
      "flooding",
      "shower",
      "basin"
    ]
  },
  {
    categoryId: "electrical",
    issueLabel: "Power Outage & Electrical Fault",
    suggestedService: "Short-Circuit Repair",
    phrases: [
      "electricity has gone off",
      "electricity is off",
      "electricity off",
      "power is out",
      "power outage",
      "no electricity",
      "no power",
      "power went off",
      "tripped breaker",
      "breaker tripping",
      "earth leakage",
      "db board",
      "electrical fault",
      "short circuit",
      "lights flickering",
      "plug not working",
      "outlet not working"
    ],
    keywords: [
      "electricity",
      "electrical",
      "electrician",
      "power",
      "outage",
      "blackout",
      "breaker",
      "tripped",
      "tripping",
      "fuse",
      "wiring",
      "wire",
      "sparks",
      "sparking",
      "outlet",
      "plug",
      "socket",
      "switch",
      "light",
      "lights",
      "lamp",
      "fan",
      "voltage"
    ]
  },
  {
    categoryId: "handyman",
    issueLabel: "Appliance & Home Fixture Repair",
    suggestedService: "Door & Lock Repair",
    phrases: [
      "broken appliance",
      "broken appliances",
      "appliance broken",
      "fridge not cooling",
      "washing machine broken",
      "stove not working",
      "oven not working",
      "dishwasher leaking",
      "tv mount",
      "assemble furniture",
      "door won't close",
      "broken lock",
      "broken hinge",
      "fix door"
    ],
    keywords: [
      "appliance",
      "appliances",
      "fridge",
      "freezer",
      "washer",
      "washing",
      "dryer",
      "oven",
      "stove",
      "microwave",
      "dishwasher",
      "handyman",
      "furniture",
      "cabinet",
      "door",
      "lock",
      "hinge",
      "shelf",
      "mount",
      "mounting",
      "wall",
      "drywall",
      "ceiling",
      "window",
      "crack",
      "broken",
      "fix",
      "repair"
    ],
    secondaryCategoryIds: ["electrical"]
  },
  {
    categoryId: "cleaning",
    issueLabel: "Home & Deep Cleaning",
    suggestedService: "Deep House Cleaning",
    phrases: [
      "deep clean",
      "deep cleaning",
      "house cleaning",
      "cleaning problem",
      "clean my house",
      "clean the house",
      "dirty carpet",
      "carpet wash",
      "move out clean",
      "post renovation",
      "clean kitchen"
    ],
    keywords: [
      "clean",
      "cleaning",
      "cleaner",
      "cleaners",
      "maid",
      "sanitize",
      "sanitise",
      "carpet",
      "rug",
      "couch",
      "sofa",
      "upholstery",
      "stain",
      "stains",
      "mold",
      "mildew",
      "dust",
      "dirty",
      "mess",
      "windows"
    ]
  },
  {
    categoryId: "gardening",
    issueLabel: "Garden & Yard Maintenance",
    suggestedService: "Lawn Grooming & Cutting",
    phrases: [
      "garden maintenance",
      "mow the lawn",
      "cut the grass",
      "overgrown yard",
      "overgrown garden",
      "trim trees",
      "tree trimming",
      "clear weeds",
      "irrigation repair",
      "sprinkler broken"
    ],
    keywords: [
      "garden",
      "gardening",
      "gardener",
      "lawn",
      "grass",
      "mow",
      "mowing",
      "yard",
      "weed",
      "weeds",
      "weeding",
      "bush",
      "bushes",
      "hedge",
      "hedges",
      "tree",
      "trees",
      "branch",
      "pruning",
      "trimming",
      "irrigation",
      "sprinkler"
    ]
  }
];

function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\s']/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function matchProblemToServices(
  rawQuery: string,
  categories: ServiceCategory[],
  providers: BusinessProvider[]
): ProblemSearchResult {
  const query = rawQuery.trim();
  const normalized = normalizeText(query);

  if (!normalized) {
    return {
      query,
      recognized: false,
      issueLabel: "",
      primaryCategory: null,
      secondaryCategories: [],
      suggestedService: null,
      matchedCategoryIds: [],
      matchedProviders: providers,
      summaryText: ""
    };
  }

  const tokens = normalized.split(" ").filter(Boolean);
  const scores = new Map<string, { score: number; rule: ProblemRule }>();

  // Score direct trade category & service matches first as baseline
  for (const cat of categories) {
    const catName = cat.name.toLowerCase();
    let base = 0;
    if (normalized === cat.id || normalized === catName) {
      base += 12;
    } else if (tokens.includes(cat.id) || tokens.includes(catName)) {
      base += 8;
    }
    for (const srv of cat.services) {
      const srvNorm = normalizeText(srv);
      if (normalized.includes(srvNorm)) {
        base += 10;
      } else {
        const srvTokens = srvNorm.split(" ").filter((t) => t.length >= 3);
        const hits = srvTokens.filter((t) => tokens.includes(t)).length;
        if (hits >= 2) base += hits * 3;
      }
    }
    if (base > 0) {
      const fallbackRule: ProblemRule = {
        categoryId: cat.id,
        suggestedService: cat.services[0] || cat.name,
        issueLabel: `${cat.name} Service`,
        keywords: [],
        phrases: []
      };
      scores.set(cat.id, { score: base, rule: fallbackRule });
    }
  }

  // Score problem descriptions against natural-language rules
  for (const rule of PROBLEM_RULES) {
    let ruleScore = 0;
    for (const phrase of rule.phrases) {
      if (normalized.includes(phrase)) {
        ruleScore += 14;
      }
    }
    for (const kw of rule.keywords) {
      if (tokens.includes(kw)) {
        // Disambiguate generic words like "broken" or "fix" with lower weight unless paired with noun
        const weight = kw === "fix" || kw === "repair" || kw === "broken" || kw === "water" ? 2 : 6;
        ruleScore += weight;
      }
    }

    if (ruleScore > 0) {
      const existing = scores.get(rule.categoryId);
      if (!existing || ruleScore > existing.score) {
        scores.set(rule.categoryId, {
          score: (existing?.score || 0) + ruleScore,
          rule
        });
      } else {
        existing.score += ruleScore;
      }

      if (rule.secondaryCategoryIds && ruleScore >= 6) {
        for (const secId of rule.secondaryCategoryIds) {
          const secExisting = scores.get(secId);
          if (!secExisting) {
            const secCat = categories.find((c) => c.id === secId);
            scores.set(secId, {
              score: Math.max(2, Math.floor(ruleScore / 3)),
              rule: {
                categoryId: secId,
                suggestedService: secCat?.services[0] || rule.suggestedService,
                issueLabel: secCat?.name || secId,
                keywords: [],
                phrases: []
              }
            });
          }
        }
      }
    }
  }

  // Only treat as recognized when meaningful problem/trade signal is found
  const ranked = Array.from(scores.entries())
    .filter(([, val]) => val.score >= 4)
    .sort((a, b) => b[1].score - a[1].score);

  if (ranked.length === 0) {
    return {
      query,
      recognized: false,
      issueLabel: "",
      primaryCategory: null,
      secondaryCategories: [],
      suggestedService: null,
      matchedCategoryIds: [],
      matchedProviders: [],
      summaryText:
        "No matching service trade found for that description. Try describing a plumbing leak, blocked drain, geyser fault, electrical outage, broken appliance, cleaning, or garden issue."
    };
  }

  const [primaryId, primaryEntry] = ranked[0];
  const primaryCategory = categories.find((c) => c.id === primaryId) || null;
  const secondaryCategories = ranked
    .slice(1)
    .map(([id]) => categories.find((c) => c.id === id))
    .filter((c): c is ServiceCategory => Boolean(c));

  // If the primary matched category has a specific matching service for the text, use it
  let suggestedService = primaryEntry.rule.suggestedService;
  if (primaryCategory && !primaryCategory.services.includes(suggestedService)) {
    suggestedService = primaryCategory.services[0] || null;
  }

  // Keep providers strictly aligned with identified category(s) — prioritize primary category first
  const primaryProviders = providers.filter((p) => p.category === primaryId);
  const secondaryIds = new Set(secondaryCategories.map((c) => c.id));
  const secondaryProviders = providers.filter(
    (p) => p.category !== primaryId && secondaryIds.has(p.category)
  );
  const matchedProviders =
    primaryProviders.length > 0 ? [...primaryProviders, ...secondaryProviders] : secondaryProviders;

  const summaryText = primaryCategory
    ? `${primaryEntry.rule.issueLabel} -> Matched to ${primaryCategory.name}${
        suggestedService ? ` (${suggestedService})` : ""
      }`
    : "";

  return {
    query,
    recognized: true,
    issueLabel: primaryEntry.rule.issueLabel,
    primaryCategory,
    secondaryCategories,
    suggestedService,
    matchedCategoryIds: ranked.map(([id]) => id),
    matchedProviders,
    summaryText
  };
}
