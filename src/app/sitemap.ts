import type { MetadataRoute } from "next";
import { prisma } from "@/lib/prisma";
import { getAllPosts } from "@/lib/blog";
import { listedCollections } from "@/lib/collections";
import { MIN_INDEXABLE_ROLES } from "@/lib/collection-page";

// Run at request time so the build doesn't need a DB connection
export const dynamic = "force-dynamic";

const BASE = "https://crushco.app";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [companies, collections, collectionRoles] = await Promise.all([
    // Only companies with something to rank on (active roles, a hiring
    // guide, or a real description). Thin pages are noindexed and left
    // out so crawl budget concentrates on pages with actual content.
    prisma.company.findMany({
      where: {
        OR: [
          { jobs: { some: { status: "ACTIVE" } } },
          { insights: { some: {} } },
          { AND: [{ description: { not: null } }, { description: { not: "" } }] },
        ],
      },
      select: { slug: true, updatedAt: true },
      orderBy: { name: "asc" },
    }),
    prisma.collection.findMany({
      where: listedCollections,
      select: { slug: true, updatedAt: true },
    }),
    // Role-type pages (/collections/sequoia/sales) with enough roles to rank.
    prisma.$queryRaw<{ slug: string; fn: string; roles: number }[]>`
      SELECT col.slug, j.role_function AS fn, count(*)::int AS roles
      FROM collections col
      JOIN collection_companies cc ON cc.collection_id = col.id
      JOIN jobs j ON j.company_id = cc.company_id AND j.status = 'ACTIVE' AND j.role_function IS NOT NULL
      GROUP BY col.slug, j.role_function`,
  ]);

  const blogPosts = getAllPosts();

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: BASE, lastModified: new Date(), changeFrequency: "weekly", priority: 1 },
    { url: `${BASE}/companies`, lastModified: new Date(), changeFrequency: "daily", priority: 0.9 },
    { url: `${BASE}/collections`, lastModified: new Date(), changeFrequency: "weekly", priority: 0.8 },
    { url: `${BASE}/blog`, lastModified: new Date(), changeFrequency: "weekly", priority: 0.8 },
  ];

  const companyRoutes: MetadataRoute.Sitemap = companies.map((c) => ({
    url: `${BASE}/companies/${c.slug}`,
    lastModified: c.updatedAt,
    changeFrequency: "daily",
    priority: 0.7,
  }));

  const collectionRoutes: MetadataRoute.Sitemap = collections.map((c) => ({
    url: `${BASE}/collections/${c.slug}`,
    lastModified: c.updatedAt,
    changeFrequency: "weekly",
    priority: 0.6,
  }));

  const listed = new Set(collections.map((c) => c.slug));
  const collectionFunctionRoutes: MetadataRoute.Sitemap = collectionRoles
    .filter((r) => listed.has(r.slug) && r.roles >= MIN_INDEXABLE_ROLES)
    .map((r) => ({
      url: `${BASE}/collections/${r.slug}/${r.fn}`,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 0.6,
    }));

  const blogRoutes: MetadataRoute.Sitemap = blogPosts.map((p) => ({
    url: `${BASE}/blog/${p.slug}`,
    lastModified: new Date(p.publishedAt),
    changeFrequency: "monthly",
    priority: 0.6,
  }));

  return [...staticRoutes, ...companyRoutes, ...collectionRoutes, ...collectionFunctionRoutes, ...blogRoutes];
}
