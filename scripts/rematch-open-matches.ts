/**
 * Re-run the current matcher over every open match and delete the ones it
 * no longer accepts — the cleanup that goes with a matcher change.
 *
 * Only touches matches that are still untouched in the inbox (not dismissed,
 * status INTERESTED, no note); anything a user marked Applied, Interviewing
 * etc. stays. Deleted, not dismissed: a dismissed match is never re-created,
 * so if a later matcher change accepts the role again it should come back.
 * --apply writes the deleted rows to a JSON file; --undo <file> re-creates them.
 *
 *   npx tsx --env-file=.env.local scripts/rematch-open-matches.ts            # dry run
 *   npx tsx --env-file=.env.local scripts/rematch-open-matches.ts --apply
 *   npx tsx --env-file=.env.local scripts/rematch-open-matches.ts --undo <file>
 */
import { writeFileSync, readFileSync } from "fs";
import { prisma } from "../src/lib/prisma";
import { doesJobMatch } from "../src/lib/matching";

type Prefs = { seniority?: string[]; remoteOnly?: boolean | null; locationFilter?: string | null } | null;

type Saved = { trackedCompanyId: string; jobId: string; notified: boolean; notifiedAt: string | null; seenAt: string | null; aiScore: number | null; createdAt: string };

async function undo(file: string) {
  const rows = JSON.parse(readFileSync(file, "utf8")) as Saved[];
  const res = await prisma.match.createMany({
    data: rows.map((r) => ({ ...r, notifiedAt: r.notifiedAt ? new Date(r.notifiedAt) : null, seenAt: r.seenAt ? new Date(r.seenAt) : null, createdAt: new Date(r.createdAt) })),
    skipDuplicates: true,
  });
  console.log(`Restored ${res.count} of ${rows.length} matches from ${file}`);
}

async function run(apply: boolean) {
  const users = await prisma.user.findMany({ select: { id: true, defaultCriteria: true } });
  const drop: (Saved & { id: string })[] = [];
  let kept = 0;

  for (const u of users) {
    const roles = (await prisma.trackedRole.findMany({ where: { userId: u.id }, select: { title: true } })).map((r) => r.title);
    const prefs = u.defaultCriteria as Prefs;
    const open = await prisma.match.findMany({
      where: { trackedCompany: { userId: u.id }, dismissed: false, applicationStatus: "INTERESTED", applicationNote: null },
      include: { job: true },
    });
    for (const m of open) {
      const ok = doesJobMatch(m.job, roles, prefs?.seniority ?? [], prefs?.remoteOnly ?? null, prefs?.locationFilter ?? null);
      if (ok) kept++;
      else drop.push({
        id: m.id, trackedCompanyId: m.trackedCompanyId, jobId: m.jobId, notified: m.notified, aiScore: m.aiScore,
        notifiedAt: m.notifiedAt?.toISOString() ?? null, seenAt: m.seenAt?.toISOString() ?? null, createdAt: m.createdAt.toISOString(),
      });
    }
  }

  console.log(`Open matches: ${kept + drop.length}. Keep ${kept}, delete ${drop.length}.`);
  if (!apply || drop.length === 0) {
    if (!apply) console.log("Dry run — pass --apply to delete.");
    return;
  }

  const file = `rematch-undo-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.json`;
  writeFileSync(file, JSON.stringify(drop.map((d) => ({ ...d, id: undefined }))));
  for (let i = 0; i < drop.length; i += 500) {
    await prisma.match.deleteMany({ where: { id: { in: drop.slice(i, i + 500).map((d) => d.id) } } });
  }
  console.log(`Deleted ${drop.length}. Undo list written to ${file}`);
}

const args = process.argv.slice(2);
const main = args[0] === "--undo" ? undo(args[1]) : run(args.includes("--apply"));
main.finally(() => prisma.$disconnect());
