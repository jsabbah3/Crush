import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { CompanyCover } from "@/components/company-cover";
import { CompanyLogo } from "@/components/company-logo";
import { PageHeader } from "@/components/brand";
import { listedCollections } from "@/lib/collections";

export const metadata = {
  title: "Collections — Crush",
  description: "Curated lists of companies grouped by theme to help you discover where to apply.",
};

export default async function CollectionsPage() {
  const collections = await prisma.collection.findMany({
    where: listedCollections,
    include: {
      companies: {
        include: { company: { select: { name: true, website: true, coverUrl: true } } },
        orderBy: { displayOrder: "asc" },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  return (
    <div className="space-y-8">
      <PageHeader title={<>Borrow a <span className="text-primary">list.</span></>}>
        Hand-picked sets of companies. Follow a whole one in a click, then drop the ones you wouldn&apos;t really
        leave for.
      </PageHeader>

      <div className="grid grid-cols-1 gap-x-5 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
        {collections.map((col) => {
          // Four covers make the mosaic; companies with a cover go first.
          const withCover = col.companies.filter((c) => c.company.coverUrl);
          const tiles = [...withCover, ...col.companies.filter((c) => !c.company.coverUrl)].slice(0, 4);
          const logos = col.companies.slice(0, 5);
          return (
            <Link
              key={col.id}
              href={`/collections/${col.slug}`}
              className="group flex flex-col gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4"
            >
              <span className="grid aspect-[16/10] grid-cols-2 grid-rows-2 gap-0.5 overflow-hidden rounded-lg bg-muted">
                {tiles.map(({ company }) => (
                  <CompanyCover
                    key={company.name}
                    name={company.name}
                    website={company.website}
                    coverUrl={company.coverUrl}
                    className="aspect-auto size-full rounded-none [&_span.tile]:size-9 [&_span.font-heading]:text-sm"
                  />
                ))}
              </span>
              <span className="space-y-1">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="truncate text-base font-semibold group-hover:underline">{col.name}</span>
                  <span className="shrink-0 text-xs font-semibold tabular-nums text-muted-foreground">
                    {col.companies.length} companies
                  </span>
                </span>
                {col.description && (
                  <span className="line-clamp-2 block text-sm leading-relaxed text-muted-foreground">{col.description}</span>
                )}
                <span className="flex gap-1 pt-1.5">
                  {logos.map(({ company }) => (
                    <CompanyLogo key={company.name} name={company.name} website={company.website} size="sm" className="size-6 rounded-md p-0" />
                  ))}
                </span>
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
