import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { listedCollections } from "@/lib/collections";

export type CollectionTileData = {
  slug: string;
  name: string;
  description: string | null;
  companyCount: number;
  openRoles: number;
  logos: { name: string; website: string | null }[];
};

/**
 * Listed collections as tiles: name, blurb, first few logos, company and
 * open-role counts. Pass `companyId` for only the collections that company is in.
 */
async function loadCollectionTiles(companyId: string | null): Promise<CollectionTileData[]> {
  const [cols, roleRows] = await Promise.all([
    prisma.collection.findMany({
      where: { ...listedCollections, ...(companyId ? { companies: { some: { companyId } } } : {}) },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        slug: true,
        name: true,
        description: true,
        _count: { select: { companies: true } },
        companies: {
          orderBy: { displayOrder: "asc" },
          take: 5,
          select: { company: { select: { name: true, website: true } } },
        },
      },
    }),
    prisma.$queryRaw<{ collection_id: string; roles: number }[]>`
      SELECT cc.collection_id, COUNT(j.id)::int AS roles
      FROM collection_companies cc
      JOIN jobs j ON j.company_id = cc.company_id AND j.status = 'ACTIVE'::job_status
      GROUP BY cc.collection_id
    `,
  ]);

  const roles = new Map(roleRows.map((r) => [r.collection_id, Number(r.roles)]));
  return cols.map((c) => ({
    slug: c.slug,
    name: c.name,
    description: c.description,
    companyCount: c._count.companies,
    openRoles: roles.get(c.id) ?? 0,
    logos: c.companies.map(({ company }) => company),
  }));
}

const cachedTiles = unstable_cache(loadCollectionTiles, ["collection-tiles-v1"], { revalidate: 600 });

/** Cached for 10 minutes — the same for every visitor, and the role counts scan every open job. */
export function getCollectionTiles({ companyId }: { companyId?: string } = {}): Promise<CollectionTileData[]> {
  return cachedTiles(companyId ?? null);
}
