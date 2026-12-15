import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { CompanyLogo } from "@/components/company-logo";
import { cn } from "@/lib/utils";
import type { CollectionTileData } from "@/lib/collection-tiles";

/** One collection as a card: logos, name, blurb, counts. */
export function CollectionTile({ col }: { col: CollectionTileData }) {
  const extra = col.companyCount - col.logos.length;
  return (
    <Link
      href={`/collections/${col.slug}`}
      className="group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
    >
      <div className="flex h-full flex-col gap-4 border border-border bg-card p-5 transition-[border-color,box-shadow,transform] duration-200 ease-[var(--ease-settle)] hover:-translate-x-0.5 hover:-translate-y-0.5 hover:border-foreground hover:shadow-[4px_4px_0_-1px_var(--foreground)]">
        <div className="flex items-center gap-1.5">
          {col.logos.map((c) => (
            <CompanyLogo key={c.name} name={c.name} website={c.website} size="sm" />
          ))}
          {extra > 0 && (
            <span className="flex size-8 items-center justify-center bg-muted font-mono text-xs font-medium tabular-nums text-muted-foreground">
              +{extra}
            </span>
          )}
        </div>

        <div className="flex-1 space-y-1">
          <p className="font-heading text-lg font-bold leading-snug tracking-[-0.01em] transition-colors group-hover:text-primary">
            {col.name}
          </p>
          {col.description && (
            <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">{col.description}</p>
          )}
        </div>

        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span className="font-mono tabular-nums">
            {col.companyCount} companies
            {col.openRoles > 0 && <> · {col.openRoles.toLocaleString()} open roles</>}
          </span>
          <ArrowRight className="size-3.5 transition-transform duration-[var(--dur-fast)] group-hover:translate-x-0.5" />
        </div>
      </div>
    </Link>
  );
}

export function CollectionGrid({ cols, className }: { cols: CollectionTileData[]; className?: string }) {
  return (
    <div className={cn("grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3", className)}>
      {cols.map((col) => (
        <CollectionTile key={col.slug} col={col} />
      ))}
    </div>
  );
}
