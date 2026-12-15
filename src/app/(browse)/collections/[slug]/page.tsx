import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { CollectionView } from "@/components/collection-view";
import { loadCollection } from "@/lib/collection-page";
import { UNLISTED_COLLECTIONS } from "@/lib/collections";

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const [{ slug }, { page }] = await Promise.all([params, searchParams]);
  const n = Number(page) > 1 ? Math.floor(Number(page)) : 1;
  const col = await prisma.collection.findUnique({ where: { slug } });
  if (!col) return {};
  return {
    title: `${col.name}${n > 1 ? ` (page ${n})` : ""} — Collections — Crush`,
    description: col.description ?? undefined,
    alternates: { canonical: `/collections/${slug}${n > 1 ? `?page=${n}` : ""}` },
    ...(UNLISTED_COLLECTIONS.includes(slug) ? { robots: { index: false, follow: false } } : {}),
  };
}

export default async function CollectionDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ subscribed?: string; page?: string }>;
}) {
  const [{ slug }, { subscribed, page }] = await Promise.all([params, searchParams]);
  const collection = await loadCollection(slug);
  if (!collection) notFound();
  return <CollectionView collection={collection} fn={null} justSubscribed={subscribed === "1"} page={Number(page) || 1} />;
}
