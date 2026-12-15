import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { CollectionView } from "@/components/collection-view";
import { collectionSubject, loadCollection, MIN_INDEXABLE_ROLES } from "@/lib/collection-page";
import { UNLISTED_COLLECTIONS } from "@/lib/collections";
import { roleFunctionBySlug } from "@/lib/role-function";

type Params = Promise<{ slug: string; fn: string }>;

/** /collections/sequoia/sales — "Sales jobs at Sequoia portfolio companies". */
export async function generateMetadata({ params }: { params: Params }) {
  const { slug, fn: fnSlug } = await params;
  const fn = roleFunctionBySlug(fnSlug);
  const col = fn ? await prisma.collection.findUnique({ where: { slug }, select: { id: true, name: true } }) : null;
  if (!fn || !col) return {};
  const [roles, companies] = await Promise.all([
    prisma.job.count({ where: { status: "ACTIVE", roleFunction: fn.slug, company: { collections: { some: { collectionId: col.id } } } } }),
    prisma.company.count({ where: { collections: { some: { collectionId: col.id } }, jobs: { some: { status: "ACTIVE", roleFunction: fn.slug } } } }),
  ]);
  const subject = collectionSubject(col.name);
  const thin = roles < MIN_INDEXABLE_ROLES;
  return {
    title: `${fn.label} jobs at ${subject} — Crush`,
    description: `${roles.toLocaleString()} open ${fn.label.toLowerCase()} roles at ${companies} ${subject}, read from their job boards and updated daily. Get the new ones by email every week.`,
    alternates: { canonical: `/collections/${slug}/${fn.slug}` },
    ...(UNLISTED_COLLECTIONS.includes(slug) || thin ? { robots: { index: false, follow: !UNLISTED_COLLECTIONS.includes(slug) } } : {}),
  };
}

export default async function CollectionFunctionPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: Promise<{ subscribed?: string; page?: string }>;
}) {
  const [{ slug, fn: fnSlug }, { subscribed, page }] = await Promise.all([params, searchParams]);
  const fn = roleFunctionBySlug(fnSlug);
  if (!fn) notFound();
  const collection = await loadCollection(slug);
  if (!collection) notFound();
  return <CollectionView collection={collection} fn={fn} justSubscribed={subscribed === "1"} page={Number(page) || 1} />;
}
