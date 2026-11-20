/**
 * Set jobs.role_function from each title (lib/role-function). Ingest sets it
 * for new and retitled roles; this fills in everything before that, and
 * re-runs cleanly after the classifier changes.
 *
 *   npx tsx --env-file=.env.local scripts/backfill-role-functions.ts
 *   ... --all   # every job, not just active ones
 */
import { prisma } from "../src/lib/prisma";
import { roleFunction } from "../src/lib/role-function";

const BATCH = 5000;

async function main() {
  const where = process.argv.includes("--all") ? {} : { status: "ACTIVE" as const };
  let cursor: string | undefined;
  let seen = 0, changed = 0;
  const tally = new Map<string, number>();
  for (;;) {
    const jobs = await prisma.job.findMany({
      where, select: { id: true, title: true, roleFunction: true }, orderBy: { id: "asc" }, take: BATCH,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
    });
    if (!jobs.length) break;
    cursor = jobs[jobs.length - 1].id;
    seen += jobs.length;
    const updates = new Map<string | null, string[]>();
    for (const j of jobs) {
      const fn = roleFunction(j.title);
      tally.set(fn ?? "none", (tally.get(fn ?? "none") ?? 0) + 1);
      if (fn !== j.roleFunction) updates.set(fn, [...(updates.get(fn) ?? []), j.id]);
    }
    for (const [fn, ids] of updates) {
      await prisma.job.updateMany({ where: { id: { in: ids } }, data: { roleFunction: fn } });
      changed += ids.length;
    }
    process.stdout.write(`\r${seen} jobs, ${changed} updated`);
  }
  console.log("\n" + [...tally].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(" · "));
}

main().finally(() => prisma.$disconnect());
