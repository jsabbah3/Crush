/**
 * Fill in company covers (their own og:image) for every company with a board.
 *   npx tsx --env-file=.env.local scripts/fetch-covers.ts [limit]
 * Safe to re-run: skips companies checked in the last 60 days.
 */
import { prisma } from "../src/lib/prisma";
import { refreshCovers } from "../src/lib/covers";

async function main() {
  const limit = Number(process.argv[2] ?? 5000);
  let total = { checked: 0, found: 0 };
  // In rounds, so progress shows and a crash loses little.
  while (total.checked < limit) {
    const r = await refreshCovers(Math.min(200, limit - total.checked), 16);
    total = { checked: total.checked + r.checked, found: total.found + r.found };
    console.log(`checked ${total.checked}, covers found ${total.found}`);
    if (r.checked === 0) break;
  }
}

main().finally(() => prisma.$disconnect());
