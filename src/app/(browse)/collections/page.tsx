import { getCollectionTiles } from "@/lib/collection-tiles";
import { CollectionGrid } from "@/components/collection-tile";

export const metadata = {
  title: "Collections — Crush",
  description: "Curated lists of companies grouped by theme to help you discover where to apply.",
};

export default async function CollectionsPage() {
  const collections = await getCollectionTiles();

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h1 className="font-heading text-[2rem] font-extrabold leading-[1.05] tracking-[-0.02em] sm:text-[2.5rem]">Collections</h1>
        <p className="text-sm text-muted-foreground">
          Hand-picked bundles of companies. Follow a whole one in a click, then cross off the ones you wouldn&apos;t really leave for.
        </p>
      </div>
      <CollectionGrid cols={collections} />
    </div>
  );
}
