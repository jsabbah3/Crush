import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { CollectionView } from "@/components/collection-view";
import { loadCollection } from "@/lib/collection-page";
import { UNLISTED_COLLECTIONS } from "@/lib/collections";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const col = await prisma.collection.findUnique({ where: { slug } });
  if (!col) return {};
  return {
    title: `${col.name} — Collections — Crush`,
    description: col.description ?? undefined,
    alternates: { canonical: `/collections/${slug}` },
    ...(UNLISTED_COLLECTIONS.includes(slug) ? { robots: { index: false, follow: false } } : {}),
  };
}

export default async function CollectionDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ subscribed?: string }>;
}) {
  const [{ slug }, { subscribed }] = await Promise.all([params, searchParams]);
  const collection = await loadCollection(slug);
  if (!collection) notFound();
  return <CollectionView collection={collection} fn={null} justSubscribed={subscribed === "1"} />;
}
