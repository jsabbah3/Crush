/**
 * Data for a collection page — the whole list, or one kind of role across it
 * (/collections/sequoia/sales) — and for the weekly collection email.
 */
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { ROLE_FUNCTIONS, type RoleFunction } from "@/lib/role-function";
import { roleKey } from "@/lib/role-key";

const DAY = 86_400_000;
export const NEW_WINDOW_DAYS = 7;

/** A role-type page with fewer roles than this is too thin to index. */
export const MIN_INDEXABLE_ROLES = 5;

/**
 * Roles that opened in the window. `createdAt` is when our daily ingest first
 * saw a role, so for a board we've read for a while it's the day it went up.
 * Not for a board we've just connected — those roles are old, only new to
 * us — so the company must have been listed before the window, and a role
 * the board itself dates (postedAt) from well before it doesn't count.
 */
export function newRoleWhere(since: Date): Prisma.JobWhereInput {
  return {
    status: "ACTIVE",
    createdAt: { gte: since },
    company: { listedAt: { lt: since } },
    OR: [{ postedAt: null }, { postedAt: { gte: new Date(since.getTime() - 3 * DAY) } }],
  };
}

export function windowStart(days = NEW_WINDOW_DAYS, now = Date.now()) {
  return new Date(now - days * DAY);
}

/** "Sequoia portfolio" → "Sequoia portfolio companies"; "Best Companies for Salespeople" stays. */
export function collectionSubject(name: string) {
  return /compan|startups/i.test(name) ? name : `${name} companies`;
}

export async function loadCollection(slug: string) {
  return prisma.collection.findUnique({
    where: { slug },
    include: {
      companies: {
        include: {
          company: {
            select: {
              id: true, name: true, slug: true, website: true, industry: true, description: true,
              _count: { select: { trackedBy: true, jobs: { where: { status: "ACTIVE" } } } },
            },
          },
        },
        orderBy: { displayOrder: "asc" },
      },
    },
  });
}

/** Open roles per kind across the companies, biggest first; kinds with none left out. */
export async function functionCounts(companyIds: string[]) {
  const rows = await prisma.job.groupBy({
    by: ["roleFunction"],
    where: { companyId: { in: companyIds }, status: "ACTIVE", roleFunction: { not: null } },
    _count: true,
  });
  const by = new Map(rows.map((r) => [r.roleFunction, r._count]));
  return ROLE_FUNCTIONS
    .map((f) => ({ ...f, count: by.get(f.slug) ?? 0 }))
    .filter((f) => f.count > 0)
    .sort((a, b) => b.count - a.count);
}

/** Open roles of one kind per company. */
export async function functionCountsByCompany(companyIds: string[], fn: RoleFunction) {
  const rows = await prisma.job.groupBy({
    by: ["companyId"],
    where: { companyId: { in: companyIds }, status: "ACTIVE", roleFunction: fn },
    _count: true,
  });
  return new Map(rows.map((r) => [r.companyId, r._count]));
}

export const newRoleSelect = {
  id: true, companyId: true, title: true, location: true, remote: true, url: true, createdAt: true, postedAt: true,
  salaryMin: true, salaryMax: true,
  company: { select: { name: true, slug: true, website: true } },
} satisfies Prisma.JobSelect;

export type NewRole = Prisma.JobGetPayload<{ select: typeof newRoleSelect }>;

/**
 * Roles that opened in the window, newest first. A role posted in five cities
 * is one role (same company, same title), so it's listed and counted once.
 */
export async function newRoles(companyIds: string[], fn: RoleFunction | null, opts: { since?: Date; take?: number } = {}) {
  const since = opts.since ?? windowStart();
  const take = opts.take ?? 30;
  const where: Prisma.JobWhereInput = { ...newRoleWhere(since), companyId: { in: companyIds }, ...(fn ? { roleFunction: fn } : {}) };
  const [rows, distinct] = await Promise.all([
    prisma.job.findMany({ where, select: newRoleSelect, orderBy: { createdAt: "desc" }, take: take * 4 }),
    prisma.job.groupBy({ by: ["companyId", "title"], where }),
  ]);
  const seen = new Set<string>();
  const roles = rows.filter((r) => {
    const key = roleKey(r.companyId, r.title);
    return seen.has(key) ? false : (seen.add(key), true);
  }).slice(0, take);
  return { roles, total: distinct.length };
}
