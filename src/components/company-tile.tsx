import Link from "next/link";
import { BriefcaseBusiness, Plus } from "lucide-react";
import { CompanyCover } from "@/components/company-cover";
import { CompanyLogo } from "@/components/company-logo";
import { FollowButton } from "@/components/follow-button";
import { cn } from "@/lib/utils";

export type TileCompany = {
  id: string;
  name: string;
  slug: string;
  website: string | null;
  coverUrl: string | null;
};

/**
 * A company on the wall: its cover, then its name with open and new roles —
 * the way a portfolio site shows a project with its counts underneath.
 */
export function CompanyTile({
  company,
  openRoles,
  newRoles = 0,
  meta,
  badge,
  follow,
  eager = false,
  className,
}: {
  company: TileCompany;
  openRoles: number;
  /** Roles first seen in the last 7 days. */
  newRoles?: number;
  /** One quiet line under the name: industry, city. */
  meta?: string | null;
  /** A short tag on the cover: "Just raised", "New on Crush". */
  badge?: string | null;
  /** Show the add-to-list button under the card. */
  follow?: { tracked: { id: string } | null; userId: string | null };
  eager?: boolean;
  className?: string;
}) {
  const href = `/companies/${company.slug}`;
  return (
    <div className={cn("group flex min-w-0 flex-col gap-2.5", className)}>
      <Link
        href={href}
        className="relative block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        tabIndex={-1}
        aria-hidden
      >
        <CompanyCover name={company.name} website={company.website} coverUrl={company.coverUrl} eager={eager} />
        {badge && (
          <span className="absolute left-2.5 top-2.5 rounded-full bg-paper/95 px-2.5 py-1 text-xs font-semibold text-foreground shadow-sm">
            {badge}
          </span>
        )}
      </Link>
      <div className="flex items-center gap-2">
        <CompanyLogo name={company.name} website={company.website} size="sm" className="size-5 rounded-[5px] p-0" />
        <Link
          href={href}
          className="min-w-0 flex-1 truncate text-[0.9375rem] font-semibold leading-tight hover:underline focus-visible:underline focus-visible:outline-none"
        >
          {company.name}
        </Link>
        <span
          className="flex shrink-0 items-center gap-1 text-xs font-semibold tabular-nums text-graphite"
          title={`${openRoles} open ${openRoles === 1 ? "role" : "roles"}`}
        >
          <BriefcaseBusiness className="size-3.5" aria-hidden />
          {openRoles.toLocaleString("en-US")}
          <span className="sr-only">open roles</span>
        </span>
        {newRoles > 0 && (
          <span
            className="flex shrink-0 items-center gap-0.5 text-xs font-bold tabular-nums text-primary"
            title={`${newRoles} new this week`}
          >
            <Plus className="size-3.5" strokeWidth={2.6} aria-hidden />
            {newRoles.toLocaleString("en-US")}
            <span className="sr-only">new this week</span>
          </span>
        )}
      </div>
      {(meta || follow) && (
        <div className="-mt-1 flex min-h-8 items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-[0.8125rem] text-muted-foreground">{meta}</span>
          {follow && (
            <FollowButton
              company={{ id: company.id, name: company.name }}
              tracked={follow.tracked}
              userId={follow.userId}
              size="sm"
              tone="quiet"
            />
          )}
        </div>
      )}
    </div>
  );
}
