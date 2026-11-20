/**
 * Look for job boards on the careers pages of companies that don't have one
 * — the way to pick up boards on systems we've just learned to read
 * (Workable, Rippling, SmartRecruiters, Breezy). Site links only: no slug
 * guessing, so no namesakes. Companies on a list or followed go first.
 *
 *   npx tsx --env-file=.env.local scripts/connect-boards.ts            # report
 *   npx tsx --env-file=.env.local scripts/connect-boards.ts --apply    # connect + ingest
 *   ... --limit 2000   # how many companies to check (default 1500)
 */
import { prisma } from "../src/lib/prisma";
import { findBoardOnSite } from "../src/lib/detect-ats";
import { ingestCompanyById } from "../src/lib/ingestion";

const APPLY = process.argv.includes("--apply");
const i = process.argv.indexOf("--limit");
const LIMIT = i > 0 ? Number(process.argv[i + 1]) : 1500;

async function main() {
  const companies = await prisma.$queryRaw<{ id: string; name: string; website: string }[]>`
    SELECT c.id, c.name, c.website FROM companies c
    WHERE c.source_type = 'manual' AND c.website IS NOT NULL AND c.website <> ''
    ORDER BY (SELECT count(*) FROM collection_companies cc WHERE cc.company_id = c.id)
           + (SELECT count(*) FROM tracked_companies t WHERE t.company_id = c.id) DESC,
             c.ats_checked_at ASC NULLS FIRST
    LIMIT ${LIMIT}`;
  console.log(`checking ${companies.length} companies without a board`);

  const found: { id: string; name: string; board: string; jobs: number }[] = [];
  const queue = [...companies];
  let done = 0;
  await Promise.all(Array.from({ length: 12 }, async () => {
    for (let c = queue.shift(); c; c = queue.shift()) {
      const m = await findBoardOnSite(c.website).catch(() => null);
      if (m) {
        // A board another company already has isn't evidence it's this one's.
        const taken = await prisma.company.findFirst({
          where: { sourceType: m.type, sourceId: { equals: m.slug, mode: "insensitive" }, id: { not: c.id } },
          select: { name: true },
        }).catch(() => null); // a board type the database doesn't have yet (before its migration): nobody has it
        if (!taken) found.push({ id: c.id, name: c.name, board: `${m.type}:${m.slug}`, jobs: m.jobCount });
      }
      if (APPLY) {
        if (m && found.at(-1)?.id === c.id) {
          await prisma.company.update({ where: { id: c.id }, data: { sourceType: m.type, sourceId: m.slug, atsCheckedAt: new Date() } });
          await ingestCompanyById(c.id).catch((e) => console.error("ingest failed", c!.name, e instanceof Error ? e.message : e));
        } else {
          await prisma.company.update({ where: { id: c.id }, data: { atsCheckedAt: new Date() } });
        }
      }
      if (++done % 100 === 0) process.stdout.write(`\r${done}/${companies.length}, ${found.length} boards`);
    }
  }));

  const byType = new Map<string, number>();
  for (const f of found) byType.set(f.board.split(":")[0], (byType.get(f.board.split(":")[0]) ?? 0) + 1);
  console.log(`\n\n${found.length} boards found: ${[...byType].map(([t, n]) => `${t} ${n}`).join(", ")}`);
  for (const f of found) console.log(`  ${f.name.padEnd(32)} ${f.board} (${f.jobs})`);
  if (!APPLY) console.log("\n(report only — --apply to connect)");
}

main().finally(() => prisma.$disconnect());
