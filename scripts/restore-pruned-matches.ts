/**
 * Bring back matches a role or filter change dismissed (see pruneStaleMatches
 * in actions/roles.ts, which used to dismiss rather than delete): open roles
 * that fit the user's criteria today, untouched in the inbox. Dismissal
 * doesn't record who did it, so a role the user ✕'d themselves can come back
 * too — they can ✕ it again. Writes an undo list.
 *
 *   npx tsx --env-file=.env.local scripts/restore-pruned-matches.ts                 # all users, dry run
 *   npx tsx --env-file=.env.local scripts/restore-pruned-matches.ts --user <id> --apply
 *   npx tsx --env-file=.env.local scripts/restore-pruned-matches.ts --undo <file>
 */
import { readFileSync, writeFileSync } from "fs";
import { prisma } from "../src/lib/prisma";
import { doesJobMatch } from "../src/lib/matching";

type Prefs = { seniority?: string[]; remoteOnly?: boolean | null; locationFilter?: string | null } | null;
const arg = (f: string) => { const i = process.argv.indexOf(f); return i > 0 ? process.argv[i + 1] : undefined; };

async function main() {
  const undo = arg("--undo");
  if (undo) {
    const ids = JSON.parse(readFileSync(undo, "utf8")) as string[];
    const r = await prisma.match.updateMany({ where: { id: { in: ids } }, data: { dismissed: true } });
    return console.log(`re-dismissed ${r.count}`);
  }
  const only = arg("--user");
  const users = await prisma.user.findMany({ where: only ? { id: only } : {}, select: { id: true, defaultCriteria: true } });
  const restore: string[] = [];
  for (const u of users) {
    const roles = (await prisma.trackedRole.findMany({ where: { userId: u.id }, select: { title: true } })).map((r) => r.title);
    const p = u.defaultCriteria as Prefs;
    const dismissed = await prisma.match.findMany({
      where: { trackedCompany: { userId: u.id }, dismissed: true, applicationStatus: "INTERESTED", applicationNote: null, job: { status: "ACTIVE" } },
      include: { job: true, trackedCompany: { select: { company: { select: { name: true } } } } },
    });
    const back = dismissed.filter((m) => doesJobMatch(m.job, roles, p?.seniority ?? [], p?.remoteOnly ?? null, p?.locationFilter ?? null));
    if (!back.length) continue;
    console.log(`${u.id}: ${back.length} of ${dismissed.length} dismissed open roles fit today`);
    for (const m of back) console.log(`  ${m.trackedCompany.company.name} — ${m.job.title} (${m.job.location ?? "-"})`);
    restore.push(...back.map((m) => m.id));
  }
  if (!process.argv.includes("--apply")) return console.log(`\n${restore.length} to restore (dry run — --apply)`);
  const file = `restore-matches-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.json`;
  writeFileSync(file, JSON.stringify(restore));
  const r = await prisma.match.updateMany({ where: { id: { in: restore } }, data: { dismissed: false } });
  console.log(`restored ${r.count}; undo list: ${file}`);
}

main().finally(() => prisma.$disconnect());
