/**
 * Merge duplicate company records: "Mistral" and "Mistral AI", "Culture Amp"
 * and "CultureAmp" — two pages, followers and collection spots split
 * between them, usually one with the job board and one without.
 *
 * Duplicates are records reading the same job board, with the same website,
 * or with the same name where only one has a website. Left alone:
 *   - companies with several real job boards on one website (3 Day Blinds
 *     Sales / Corporate) — each board is a record of its own on purpose;
 *   - any group where a record to be merged away has a user's application
 *     progress on its roles (reported for a human).
 *
 * The record with the most going for it (open roles, followers, collections,
 * a board) is kept. The others' followers, collection spots, guides, posts
 * and LinkedIn matches move to it; blank fields on it are filled from them;
 * their URLs redirect to it; then they're deleted.
 *
 *   npx tsx --env-file=.env.local scripts/merge-duplicates.ts           # report
 *   npx tsx --env-file=.env.local scripts/merge-duplicates.ts --apply
 */
import { prisma } from "../src/lib/prisma";
import { ingestCompanyById } from "../src/lib/ingestion";

const APPLY = process.argv.includes("--apply");

const host = (u: string | null) => {
  if (!u) return null;
  try {
    return new URL(u.startsWith("http") ? u : `https://${u}`).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return null;
  }
};
/** "Code 42" = "Code42", "Yhat, Inc." = "Yhat", "SingleStore (fka MemSQL)" = "SingleStore". */
const strictName = (n: string) =>
  n.toLowerCase().replace(/\(.*?\)/g, "").replace(/&/g, "and").replace(/[.,]/g, " ")
    .replace(/\s+(inc|llc|ltd|corp|co)\s*$/g, "").replace(/[^a-z0-9]/g, "");
/** Also "Pika" = "Pika Labs" — but so would "Rocket" = "Rocket Lab", so this one needs more evidence. */
const looseName = (n: string) => strictName(n).replace(/(technologies|labs?|ai|hq|io|app)$/, "");
const stem = (h: string | null) => (h ?? "").split(".")[0].replace(/^(?:try|use|get|join|with|go|meet|hey)(?=[a-z]{4})/, "").replace(/[^a-z0-9]/g, "");
// Hosts unrelated companies share: profiles on someone else's site.
const SHARED_HOST = /(^|\.)(linkedin|twitter|x|facebook|instagram|github|medium|crunchbase|angel|wellfound|ycombinator|youtube|linktr|bit|google|apple|notion|webflow|wixsite|substack)\.(com|co|io|site|ee|ly)$/;

const select = {
  id: true, name: true, slug: true, website: true, description: true, logoUrl: true, industry: true,
  headquarters: true, size: true, fundingStage: true, sourceType: true, sourceId: true, tags: true,
  blogRssUrl: true, recentlyFundedAt: true, discoveredVia: true, listedAt: true, createdAt: true,
  _count: { select: { jobs: { where: { status: "ACTIVE" as const } }, trackedBy: true, collections: true, insights: true } },
};
type C = Awaited<ReturnType<typeof load>>[number];
const load = () => prisma.company.findMany({ select });

/** Its board is named for it: greenhouse:fireblocks is Fireblocks', not Dynamic Labs'. */
const boardNamedFor = (c: C) => {
  const slug = (c.sourceId ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return !!slug && (slug === strictName(c.name) || slug === looseName(c.name) || slug === stem(host(c.website)));
};

const score = (c: C) =>
  c._count.jobs * 1000 + c._count.trackedBy * 100 + (boardNamedFor(c) ? 50 : 0) + c._count.collections * 10 +
  c._count.insights * 5 + (c.sourceType !== "manual" ? 3 : 0) + (c.website ? 1 : 0);

// Board ids that are bits of a URL, not a company (boards.greenhouse.io/embed/…).
const JUNK_BOARD = /^(?:embed|api|v1|js|jobs|job_board|job_app)$/i;

function groups(all: C[]): C[][] {
  const out: C[][] = [];
  const taken = new Set<string>();
  const add = (g: C[]) => {
    const fresh = g.filter((c) => !taken.has(c.id));
    if (fresh.length > 1) { out.push(fresh); fresh.forEach((c) => taken.add(c.id)); }
  };
  // One job board, two records ("Mistral" / "Mistral AI" both reading ashby:mistral.ai).
  const byBoard = new Map<string, C[]>();
  for (const c of all) {
    if (c.sourceType === "manual" || !c.sourceId || JUNK_BOARD.test(c.sourceId)) continue;
    const k = `${c.sourceType}:${c.sourceId.toLowerCase()}`;
    byBoard.set(k, [...(byBoard.get(k) ?? []), c]);
  }
  for (const g of byBoard.values()) add(g);
  const byHost = new Map<string, C[]>();
  for (const c of all) {
    const h = host(c.website);
    if (h && !SHARED_HOST.test(h) && !taken.has(c.id)) byHost.set(h, [...(byHost.get(h) ?? []), c]);
  }
  for (const g of byHost.values()) add(g);
  const sites = (g: C[]) => new Set(g.map((c) => host(c.website)).filter(Boolean)).size;
  const byName = (key: (n: string) => string) => {
    const m = new Map<string, C[]>();
    for (const c of all) {
      if (taken.has(c.id)) continue;
      const k = key(c.name);
      if (k.length >= 3) m.set(k, [...(m.get(k) ?? []), c]);
    }
    return m;
  };
  // Same name, and they don't name different websites.
  for (const g of byName(strictName).values()) if (sites(g) <= 1) add(g);
  // "Pika" and "Pika Labs": only when one has the website, its domain is the
  // bare name (pika.art), it has the job board, and the others are empty
  // records — no website, roles or followers of their own.
  for (const [k, g] of byName(looseName)) {
    if (g.length < 2 || sites(g) !== 1) continue;
    const site = g.find((c) => c.website)!;
    const rest = g.filter((c) => c !== site);
    if (stem(host(site.website)) === k && site.sourceType !== "manual" &&
        rest.every((c) => !c.website && c._count.jobs === 0 && c._count.trackedBy === 0)) out.push([site, ...rest]);
  }
  return out;
}

/** Several different boards that each have roles: one company, several real boards. */
const multiBoard = (g: C[]) =>
  new Set(g.filter((c) => c.sourceType !== "manual" && c._count.jobs > 0).map((c) => `${c.sourceType}:${c.sourceId?.toLowerCase()}`)).size > 1;

/**
 * The name that matches the website wins when they're different names:
 * navan.com is "Navan", not "TripActions". Not when one just adds a suffix —
 * "Scale AI" stays "Scale AI" though the site is scale.com.
 */
function betterName(keep: C, lose: C): boolean {
  if (looseName(keep.name) === looseName(lose.name)) return false;
  // "Google DeepMind" already says "DeepMind".
  if (strictName(keep.name).includes(strictName(lose.name))) return false;
  const site = stem(host(keep.website ?? lose.website));
  return !!site && strictName(lose.name) === site && strictName(keep.name) !== site;
}

async function merge(keep: C, lose: C) {
  const rename = betterName(keep, lose);
  // Followers: move them, unless they already follow the keeper.
  const followers = await prisma.trackedCompany.findMany({ where: { companyId: lose.id }, select: { id: true, userId: true } });
  const already = new Set((await prisma.trackedCompany.findMany({
    where: { companyId: keep.id, userId: { in: followers.map((f) => f.userId) } }, select: { userId: true },
  })).map((t) => t.userId));
  const spots = await prisma.collectionCompany.findMany({ where: { companyId: lose.id } });
  const keeperIn = new Set((await prisma.collectionCompany.findMany({ where: { companyId: keep.id }, select: { collectionId: true } })).map((c) => c.collectionId));

  await prisma.$transaction([
    ...followers.filter((f) => !already.has(f.userId)).map((f) =>
      prisma.trackedCompany.update({ where: { id: f.id }, data: { companyId: keep.id } })),
    // Collection spots, keeping the loser's place in the list.
    prisma.collectionCompany.deleteMany({ where: { companyId: lose.id } }),
    prisma.collectionCompany.createMany({
      data: spots.filter((s) => !keeperIn.has(s.collectionId)).map((s) => ({ ...s, companyId: keep.id })),
      skipDuplicates: true,
    }),
    prisma.companyInsight.updateMany({ where: { companyId: lose.id }, data: { companyId: keep.id } }),
    prisma.linkedInConnection.updateMany({ where: { companyId: lose.id }, data: { companyId: keep.id } }),
    prisma.$executeRaw`UPDATE company_signals s SET company_id = ${keep.id}::uuid WHERE s.company_id = ${lose.id}::uuid
      AND NOT EXISTS (SELECT 1 FROM company_signals k WHERE k.company_id = ${keep.id}::uuid AND k.url IS NOT DISTINCT FROM s.url)`,
    prisma.fundingSignal.updateMany({ where: { companyId: lose.id }, data: { companyId: keep.id } }),
    // Old URLs, including ones that already redirected to the loser.
    prisma.companySlugRedirect.updateMany({ where: { companyId: lose.id }, data: { companyId: keep.id } }),
    prisma.company.delete({ where: { id: lose.id } }),
    prisma.company.update({
      where: { id: keep.id },
      data: {
        // Taking the loser's name takes its URL too; the keeper's old one redirects.
        ...(rename ? { name: lose.name, slug: lose.slug } : {}),
        website: keep.website ?? lose.website,
        description: keep.description || lose.description,
        logoUrl: keep.logoUrl ?? lose.logoUrl,
        industry: keep.industry ?? lose.industry,
        headquarters: keep.headquarters ?? lose.headquarters,
        size: keep.size ?? lose.size,
        fundingStage: keep.fundingStage ?? lose.fundingStage,
        blogRssUrl: keep.blogRssUrl ?? lose.blogRssUrl,
        discoveredVia: keep.discoveredVia ?? lose.discoveredVia,
        tags: [...new Set([...keep.tags, ...lose.tags])],
        recentlyFundedAt: [keep.recentlyFundedAt, lose.recentlyFundedAt].filter(Boolean).sort((a, b) => b!.getTime() - a!.getTime())[0] ?? null,
        // The loser's board, if the keeper has none (it'll be read below).
        ...(keep.sourceType === "manual" && lose.sourceType !== "manual" ? { sourceType: lose.sourceType, sourceId: lose.sourceId } : {}),
      },
    }),
    prisma.companySlugRedirect.create({ data: { slug: rename ? keep.slug : lose.slug, companyId: keep.id } }),
  ]);
  if (rename) Object.assign(keep, { name: lose.name, slug: lose.slug });
  return { boardMoved: keep.sourceType === "manual" && lose.sourceType !== "manual" };
}

async function main() {
  const all = await load();
  const found = groups(all);
  const plan: { keep: C; lose: C[] }[] = [];
  const skipped: string[] = [];
  for (const g of found) {
    if (multiBoard(g)) { skipped.push(`several boards: ${g.map((c) => c.name).join(" / ")}`); continue; }
    const [keep, ...lose] = [...g].sort((a, b) => score(b) - score(a) || a.createdAt.getTime() - b.createdAt.getTime());
    const progress = await prisma.match.count({
      where: { job: { companyId: { in: lose.map((l) => l.id) } }, applicationStatus: { not: "INTERESTED" } },
    });
    if (progress) { skipped.push(`application progress on ${lose.map((l) => l.name).join(", ")} (keeping ${keep.name})`); continue; }
    plan.push({ keep, lose });
  }

  const fmt = (c: C) => `${c.name} [${c.slug}]${c._count.jobs ? ` ${c._count.jobs} roles` : ""}${c._count.trackedBy ? ` ${c._count.trackedBy} followers` : ""}${c._count.collections ? ` in ${c._count.collections} lists` : ""}`;
  for (const p of plan) {
    const renamed = p.lose.find((l) => betterName(p.keep, l));
    console.log(`keep ${fmt(p.keep)}${renamed ? ` (as "${renamed.name}")` : ""}  ←  ${p.lose.map(fmt).join("  ·  ")}`);
  }
  console.log(`\n${plan.length} groups, ${plan.reduce((n, p) => n + p.lose.length, 0)} records to merge away`);
  if (skipped.length) console.log(`\nleft alone (${skipped.length}):\n  ${skipped.join("\n  ")}`);
  if (!APPLY) return console.log("\n(report only — --apply to merge)");

  let merged = 0;
  for (const p of plan) {
    let boardMoved = false;
    for (const l of p.lose) {
      try {
        boardMoved = (await merge(p.keep, l)).boardMoved || boardMoved;
        merged++;
      } catch (e) {
        console.error(`failed ${l.name} → ${p.keep.name}:`, e instanceof Error ? e.message : e);
      }
    }
    if (boardMoved) await ingestCompanyById(p.keep.id).catch(() => null);
  }
  console.log(`merged ${merged} records`);
}

main().finally(() => prisma.$disconnect());
