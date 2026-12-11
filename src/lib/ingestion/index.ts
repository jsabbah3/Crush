import { prisma } from "@/lib/prisma";
import { doesJobMatch } from "@/lib/matching";
import { fetchGreenhouseJobs } from "./greenhouse";
import { fetchLeverJobs } from "./lever";
import { fetchAshbyJobs } from "./ashby";
import { fetchGemJobs } from "./gem";
import { fetchRemotiveJobs, normalizeCompanyName } from "./remotive";
import { fetchTheMuseJobs } from "./the-muse";
import { type IngestedJob, parseSalary } from "./normalize";
import { fetchWorkableJobs } from "./workable";
import { fetchRipplingJobs } from "./rippling";
import { fetchSmartRecruitersJobs } from "./smartrecruiters";
import { fetchBreezyJobs } from "./breezy";
import { roleFunction } from "@/lib/role-function";
import { ATS_SOURCES } from "@/lib/ats-sources";

type UserPrefs = {
  seniority?: string[];
  remoteOnly?: boolean | null;
  locationFilter?: string | null;
};

export type IngestionResult = {
  companiesProcessed: number;
  newJobs: number;
  newMatches: number;
  errors: string[];
};

// ── shared: persist new jobs + create matches ─────────────────────────────────

// A reopened or renamed posting is news again only if it was (re)published
// recently — otherwise it lands in the inbox quietly, without an email.
const FRESH_MS = 3 * 86_400_000;
function isFresh(postedAt: Date | null): boolean {
  return !!postedAt && Date.now() - postedAt.getTime() < FRESH_MS;
}

/** Posting text per job, for boards whose list omits it. Capped per company
 *  per run (a 900-role Workday board's first ingest); the rest is filled in
 *  on later runs. */
const DESCRIBE_CAP = 150;
async function describe(jobs: IngestedJob[]) {
  const todo = jobs.filter((j) => j.describe && !j.description).slice(0, DESCRIBE_CAP);
  for (let i = 0; i < todo.length; i += 6) {
    await Promise.all(todo.slice(i, i + 6).map(async (j) => {
      j.description = await j.describe!().catch(() => "");
      if (j.salaryMin == null) {
        const s = parseSalary(j.description);
        if (s) Object.assign(j, { salaryMin: s.min, salaryMax: s.max, currency: s.currency });
      }
    }));
  }
}

async function persistJobs(
  companyId: string,
  companySlug: string,
  fetched: IngestedJob[],
): Promise<{ newJobs: number; newMatches: number }> {
  if (fetched.length === 0) return { newJobs: 0, newMatches: 0 };

  const existing = await prisma.job.findMany({
    where: {
      companyId,
      externalJobId: { in: fetched.map((j) => j.externalJobId) },
    },
    select: { id: true, externalJobId: true, status: true, title: true, location: true, remote: true, url: true },
  });
  const existingById = new Map(existing.map((j) => [j.externalJobId, j]));

  // First-ever ingest of this company (it had no jobs at all before now):
  // its current roles are backfill, not "just opened". Without this, sourcing
  // a company that was previously unsourced (e.g. via scripts/detect-and-source
  // or ingest-on-follow) would blast every tracker a "just opened" alert for
  // long-standing roles. Established companies keep alerting on genuinely new
  // postings.
  const companyHadJobs = existing.length > 0 || (await prisma.job.count({ where: { companyId } })) > 0;

  // Postings we already hold. Boards reuse a posting's id when a role is
  // reopened or renamed ("Customer Growth Manager" → "Account Manager,
  // Renewals & Expansion"), so a known id can come back after we closed it,
  // or under a new title. Reopen it and refresh what it says — and if it now
  // reads as a different role, run it past the matcher again.
  const reconsider: string[] = [];
  const updates: Promise<unknown>[] = [];
  for (const job of fetched) {
    const prev = existingById.get(job.externalJobId);
    if (!prev) continue;
    const title = job.title.trim();
    const location = job.location?.trim() || null;
    const reopened = prev.status === "CLOSED";
    const retitled = prev.title.trim() !== title;
    const moved = prev.location !== location || prev.remote !== job.remote || prev.url !== job.url;
    if (!reopened && !retitled && !moved) continue;
    if (reopened || retitled) reconsider.push(prev.id);
    updates.push(
      prisma.job.update({
        where: { id: prev.id },
        data: {
          status: "ACTIVE",
          title,
          roleFunction: roleFunction(title),
          description: job.description,
          type: job.type,
          location,
          remote: job.remote,
          url: job.url,
          postedAt: job.postedAt,
          salaryMin: job.salaryMin ?? null,
          salaryMax: job.salaryMax ?? null,
          currency: job.currency ?? "USD",
        },
      }),
    );
  }
  for (let i = 0; i < updates.length; i += 25) await Promise.all(updates.slice(i, i + 25));

  const incoming = fetched.filter((j) => !existingById.has(j.externalJobId));
  await describe(incoming);
  // Roles from an earlier run whose text we didn't get to (the per-run cap).
  const undescribed = fetched.filter((j) => j.describe && existingById.has(j.externalJobId));
  if (undescribed.length) {
    const empty = new Set((await prisma.job.findMany({
      where: { companyId, description: "", externalJobId: { in: undescribed.map((j) => j.externalJobId) } },
      select: { externalJobId: true },
    })).map((j) => j.externalJobId));
    const fill = undescribed.filter((j) => empty.has(j.externalJobId));
    await describe(fill);
    for (const j of fill.filter((j) => j.description)) {
      await prisma.job.updateMany({
        where: { companyId, externalJobId: j.externalJobId },
        data: { description: j.description, salaryMin: j.salaryMin ?? null, salaryMax: j.salaryMax ?? null, currency: j.currency ?? "USD" },
      });
    }
  }
  const created = incoming.length
    ? await prisma.job.createManyAndReturn({
        data: incoming.map((job) => ({
          title: job.title.trim(),
          roleFunction: roleFunction(job.title),
          slug: buildSlug(companySlug, job.externalJobId),
          description: job.description,
          type: job.type,
          location: job.location?.trim() || null,
          remote: job.remote,
          url: job.url,
          postedAt: job.postedAt,
          externalJobId: job.externalJobId,
          companyId,
          salaryMin: job.salaryMin ?? null,
          salaryMax: job.salaryMax ?? null,
          currency: job.currency ?? "USD",
        })),
        skipDuplicates: true,
      })
    : [];
  // First roles we've ever held for this company: that's when it's "listed".
  if (created.length > 0 || reconsider.length > 0) {
    await prisma.company.updateMany({ where: { id: companyId, listedAt: null }, data: { listedAt: new Date() } });
  }

  const revisited = reconsider.length
    ? await prisma.job.findMany({ where: { id: { in: reconsider } } })
    : [];
  if (created.length === 0 && revisited.length === 0) return { newJobs: 0, newMatches: 0 };

  const tracked = await prisma.trackedCompany.findMany({
    // Every follower gets the match in their inbox; whether it's also
    // emailed (emailAlerts, paused, alert mode) is notifications.ts's call.
    where: { companyId },
    include: { user: { select: { defaultCriteria: true } } },
  });
  if (tracked.length === 0) return { newJobs: created.length, newMatches: 0 };

  const userIds = [...new Set(tracked.map((tc) => tc.userId))];
  const roleRows = await prisma.trackedRole.findMany({
    where: { userId: { in: userIds } },
    select: { userId: true, title: true },
  });
  const rolesByUserId = new Map<string, string[]>();
  for (const r of roleRows) {
    if (!rolesByUserId.has(r.userId)) rolesByUserId.set(r.userId, []);
    rolesByUserId.get(r.userId)!.push(r.title);
  }

  // `notified: true` means "don't email this one": backfill on a company's
  // first ingest, and reopened/renamed postings that aren't recent.
  const candidates = [
    ...created.map((job) => ({ job, silent: !companyHadJobs })),
    ...revisited.map((job) => ({ job, silent: !isFresh(job.postedAt) })),
  ];

  let newMatches = 0;
  for (const { job, silent } of candidates) {
    for (const tc of tracked) {
      const prefs = tc.user.defaultCriteria as UserPrefs | null;
      const userRoles = rolesByUserId.get(tc.userId) ?? [];
      if (
        doesJobMatch(
          job,
          userRoles,
          prefs?.seniority ?? [],
          prefs?.remoteOnly ?? null,
          prefs?.locationFilter ?? null,
        )
      ) {
        try {
          await prisma.match.create({
            data: { trackedCompanyId: tc.id, jobId: job.id, notified: silent },
          });
          newMatches++;
        } catch {
          // Unique constraint — match already exists
        }
      }
    }
  }

  return { newJobs: created.length, newMatches };
}

// ── ATS sources: Greenhouse / Lever / Ashby ───────────────────────────────────

/**
 * Close any jobs in our DB that are no longer present in the ATS feed.
 * Only called for ATS sources where the API returns the complete active listing.
 * Returns the number of jobs closed.
 */
async function closeStaleJobs(companyId: string, fetchedIds: string[]): Promise<number> {
  if (fetchedIds.length === 0) return 0; // Safety: don't close everything if the fetch returned nothing

  const fetchedSet = new Set(fetchedIds);

  const activeJobs = await prisma.job.findMany({
    where: { companyId, status: "ACTIVE" },
    select: { id: true, externalJobId: true },
  });

  const staleIds = activeJobs
    .filter((j) => j.externalJobId && !fetchedSet.has(j.externalJobId))
    .map((j) => j.id);

  if (staleIds.length === 0) return 0;

  await prisma.job.updateMany({
    where: { id: { in: staleIds } },
    data: { status: "CLOSED" },
  });

  return staleIds.length;
}

const INGEST_CONCURRENCY = 6;

async function runAtsIngestion(): Promise<IngestionResult> {
  const companies = await prisma.company.findMany({
    where: {
      sourceType: { in: [...ATS_SOURCES] },
      sourceId: { not: null },
    },
  });

  let newJobs = 0;
  let newMatches = 0;
  const errors: string[] = [];

  // Several boards at a time: ~1,900 boards one after another is ~7 minutes
  // of fetching alone, past the cron's 300s limit, and every company after
  // the cut-off would silently go unread.
  let next = 0;
  const worker = async () => {
    while (next < companies.length) {
      const company = companies[next++];
      await ingestOne(company);
    }
  };
  const ingestOne = async (company: (typeof companies)[number]) => {
    try {
      const jobs = await fetchAtsJobs(company.sourceType, company.sourceId!);
      if (jobs.length === 0) {
        // Log a warning — could be a wrong ATS slug or a genuine hiring pause
        errors.push(`[ATS:zero-jobs] ${company.name} (${company.sourceType}/${company.sourceId}) returned 0 jobs — may need re-validation`);
      }
      const [r] = await Promise.all([
        persistJobs(company.id, company.slug, jobs),
        closeStaleJobs(company.id, jobs.map((j) => j.externalJobId)),
      ]);
      newJobs += r.newJobs;
      newMatches += r.newMatches;
    } catch (err) {
      errors.push(`[ATS] ${company.name}: ${err instanceof Error ? err.message : String(err)}`);
    }
  };
  await Promise.all(Array.from({ length: INGEST_CONCURRENCY }, worker));

  return { companiesProcessed: companies.length, newJobs, newMatches, errors };
}

export function fetchAtsJobs(sourceType: string, sourceId: string): Promise<IngestedJob[]> {
  switch (sourceType) {
    case "greenhouse": return fetchGreenhouseJobs(sourceId);
    case "lever":      return fetchLeverJobs(sourceId);
    case "ashby":      return fetchAshbyJobs(sourceId);
    case "gem":        return fetchGemJobs(sourceId);
    case "workable":   return fetchWorkableJobs(sourceId);
    case "rippling":   return fetchRipplingJobs(sourceId);
    case "smartrecruiters": return fetchSmartRecruitersJobs(sourceId);
    case "breezy":     return fetchBreezyJobs(sourceId);
    default:           return Promise.resolve([]);
  }
}

// ── Aggregate sources: Remotive / The Muse ────────────────────────────────────
// Fetch all jobs in bulk, then match by normalised company name.

/**
 * Close aggregate-sourced jobs that disappeared from their source feed.
 * Only valid for sources whose feed is a COMPLETE listing (Remotive is a
 * single full dump; The Muse is paginated with a page cap, so absence
 * there does NOT mean the job is gone — never call this for it).
 * External ids are source-prefixed, so scoping by prefix can't touch
 * ATS-managed jobs. The floor guard protects against a half-broken feed
 * response mass-closing live jobs.
 */
async function closeMissingAggregateJobs(
  idPrefix: string,
  fetchedIds: Set<string>,
  minFeedSize: number,
): Promise<number> {
  if (fetchedIds.size < minFeedSize) return 0;

  const active = await prisma.job.findMany({
    where: { status: "ACTIVE", externalJobId: { startsWith: idPrefix } },
    select: { id: true, externalJobId: true },
  });
  const staleIds = active
    .filter((j) => j.externalJobId && !fetchedIds.has(j.externalJobId))
    .map((j) => j.id);
  if (staleIds.length === 0) return 0;

  await prisma.job.updateMany({
    where: { id: { in: staleIds } },
    data: { status: "CLOSED" },
  });
  return staleIds.length;
}

async function runAggregateIngestion(
  label: string,
  fetchAll: () => Promise<Map<string, IngestedJob[]>>,
  closeMissing?: { idPrefix: string; minFeedSize: number },
): Promise<IngestionResult> {
  const jobsByName = await fetchAll();

  const companies = await prisma.company.findMany({
    select: { id: true, name: true, slug: true },
  });

  let companiesProcessed = 0;
  let newJobs = 0;
  let newMatches = 0;
  const errors: string[] = [];

  for (const company of companies) {
    const jobs = jobsByName.get(normalizeCompanyName(company.name));
    if (!jobs?.length) continue;

    companiesProcessed++;
    try {
      const r = await persistJobs(company.id, company.slug, jobs);
      newJobs += r.newJobs;
      newMatches += r.newMatches;
    } catch (err) {
      errors.push(`[${label}] ${company.name}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  if (closeMissing) {
    try {
      const allFetchedIds = new Set<string>();
      for (const jobs of jobsByName.values()) {
        for (const j of jobs) allFetchedIds.add(j.externalJobId);
      }
      await closeMissingAggregateJobs(closeMissing.idPrefix, allFetchedIds, closeMissing.minFeedSize);
    } catch (err) {
      errors.push(`[${label}:close-missing] ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return { companiesProcessed, newJobs, newMatches, errors };
}

// ── main entry point ──────────────────────────────────────────────────────────

export async function ingestCompanyById(companyId: string): Promise<{ newJobs: number; newMatches: number }> {
  const company = await prisma.company.findUnique({ where: { id: companyId } });
  if (!company || !company.sourceId || company.sourceType === "manual") return { newJobs: 0, newMatches: 0 };
  const jobs = await fetchAtsJobs(company.sourceType, company.sourceId);
  const [result] = await Promise.all([
    persistJobs(company.id, company.slug, jobs),
    closeStaleJobs(company.id, jobs.map((j) => j.externalJobId)),
  ]);
  return result;
}

export async function runIngestion(): Promise<IngestionResult> {
  const results = await Promise.allSettled([
    runAtsIngestion(),
    // Remotive's API returns its complete active listing, so jobs absent
    // from the feed are genuinely closed. (The Muse is page-capped — its
    // absence means nothing, so it gets no closeMissing config.)
    runAggregateIngestion("Remotive", fetchRemotiveJobs, {
      idPrefix: "remotive-",
      minFeedSize: 100,
    }),
    runAggregateIngestion("The Muse", fetchTheMuseJobs),
  ]);

  return results.reduce<IngestionResult>(
    (acc, r) => {
      if (r.status === "fulfilled") {
        acc.companiesProcessed += r.value.companiesProcessed;
        acc.newJobs += r.value.newJobs;
        acc.newMatches += r.value.newMatches;
        acc.errors.push(...r.value.errors);
      } else {
        acc.errors.push(String(r.reason));
      }
      return acc;
    },
    { companiesProcessed: 0, newJobs: 0, newMatches: 0, errors: [] },
  );
}

// ── helpers ───────────────────────────────────────────────────────────────────

function buildSlug(companySlug: string, externalJobId: string): string {
  const safe = externalJobId.replace(/[^a-z0-9-]/gi, "-").toLowerCase().slice(0, 40);
  return `${companySlug}-${safe}`;
}
