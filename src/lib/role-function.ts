/**
 * What kind of role a job is, from its title: sales, engineering, …
 *
 * A title can name several functions ("Software Engineer, Sales Tools",
 * "Sales Engineer", "Product Manager, Engineering Platform"). The one named
 * first is what the job is — the rest describe who it's for — so the match
 * nearest the start wins, and ties go to the earlier entry below.
 *
 * Kept to plain words so the same patterns could run in SQL if ever needed.
 */

export const ROLE_FUNCTIONS = [
  { slug: "sales", label: "Sales" },
  { slug: "customer-success", label: "Customer success" },
  { slug: "marketing", label: "Marketing" },
  { slug: "product", label: "Product" },
  { slug: "design", label: "Design" },
  { slug: "data", label: "Data" },
  { slug: "engineering", label: "Engineering" },
  { slug: "operations", label: "Operations" },
] as const;

export type RoleFunction = (typeof ROLE_FUNCTIONS)[number]["slug"];

const PATTERNS: [RoleFunction, string[]][] = [
  ["customer-success", [
    "customer success", "csm", "customer support", "support specialist", "support engineer", "support agent",
    "technical support", "customer experience", "customer care", "technical account manager", "implementation",
    "onboarding specialist", "onboarding manager", "client services", "client success", "customer operations",
  ]],
  ["sales", [
    "sales", "account executive", "ae", "sdr", "bdr", "business development", "account manager", "account director",
    "solutions engineer", "solutions consultant", "presales", "pre-sales", "revenue", "partnerships", "partner manager",
    "go-to-market", "gtm", "deal desk", "solutions consulting", "client solutions", "account development",
    "sales development", "commercial", "enterprise account", "territory", "channel manager", "alliances",
  ]],
  ["marketing", [
    "marketing", "marketer", "product marketing", "head of product marketing", "director of product marketing",
    "director, product marketing", "vp product marketing", "vp of product marketing", "brand", "content", "communications", "comms", "public relations", "pr manager",
    "demand gen", "demand generation", "seo", "social media", "copywriter", "lifecycle", "community manager",
    "events manager", "field marketing", "growth marketing", "media buyer", "paid media", "performance marketing", "developer relations", "devrel", "developer advocate",
  ]],
  ["product", [
    "product manager", "product management", "product owner", "product lead", "head of product", "vp product",
    "vp of product", "director of product", "director, product", "chief product", "group product", "product director",
    "technical program manager", "tpm", "pm",
  ]],
  ["design", [
    "designer", "design lead", "head of design", "design director", "ux", "ui", "user experience", "user researcher",
    "ux researcher", "creative director", "illustrator", "motion design", "brand design", "creative",
    "head of product design", "director of product design", "vp of product design", "product design", "industrial design", "design",
  ]],
  ["data", [
    "data scientist", "data analyst", "data engineer", "analytics", "business intelligence", "bi analyst",
    "data science", "business analyst", "data platform", "analyst", "data governance", "statistician",
  ]],
  ["engineering", [
    "engineer", "engineering", "developer", "swe", "sre", "devops", "architect", "programmer", "technical staff",
    "researcher", "research scientist", "scientist", "machine learning", "ml", "infrastructure", "firmware", "qa",
    "security", "technologist", "cto", "mts", "tech lead", "technical lead", "ui engineer", "ux engineer",
    "frontend", "front-end", "backend", "back-end", "full stack", "full-stack", "rtl", "asic", "fpga", "silicon",
    "ic designer", "ic design", "chip", "hardware", "physical design", "analog", "verification", "civil",
  ]],
  ["operations", [
    "operations", "ops", "recruiter", "recruiting", "talent", "people", "hr", "human resources", "finance", "financial",
    "accountant", "accounting", "controller", "fp&a", "legal", "counsel", "paralegal", "attorney", "compliance",
    "chief of staff", "executive assistant", "office manager", "program manager", "project manager", "strategy",
    "bizops", "procurement", "payroll", "tax", "treasury", "workplace", "administrative", "coordinator",
    "revenue accountant", "revenue accounting", "benefits", "policy", "government affairs", "supply chain", "sourcing",
    "logistics",
  ]],
];

// Titles that read like one of the above but aren't ("Board Certified
// Behavior Analyst" isn't data, "AI Tutor" gigs aren't anything we list by).
const NOT_A_FUNCTION = ["behavior analyst", "behavior technician", "bcba", "ai trainer", "ai tutor"];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const COMPILED = [...PATTERNS, [null, NOT_A_FUNCTION] as const].map(([fn, words]) => ({
  fn,
  // Whole words only: "pm" not in "development", "ae" not in "aerospace".
  re: new RegExp(`(?<![a-z0-9])(?:${words.map(escape).sort((a, b) => b.length - a.length).join("|")})(?![a-z0-9])`, "i"),
}));

export function roleFunction(title: string): RoleFunction | null {
  const t = title.replace(/[’']/g, "'");
  // Earliest match wins; at the same spot, the longer phrase ("ui engineer"
  // over "ui", "revenue accountant" over "revenue").
  let best: { fn: RoleFunction | null; at: number; len: number } | null = null;
  for (const { fn, re } of COMPILED) {
    const m = re.exec(t);
    if (m && (!best || m.index < best.at || (m.index === best.at && m[0].length > best.len))) {
      best = { fn, at: m.index, len: m[0].length };
    }
  }
  return best?.fn ?? null;
}

export function roleFunctionBySlug(slug: string) {
  return ROLE_FUNCTIONS.find((f) => f.slug === slug) ?? null;
}
