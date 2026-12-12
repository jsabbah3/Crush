"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Search, ChevronDown, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { isJustRaised, isNewOnCrush } from "@/lib/freshness-dates";
import { CompanyTile } from "@/components/company-tile";
import type { Sort } from "@/app/(browse)/companies/page";

type Company = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  industry: string | null;
  headquarters: string | null;
  website: string | null;
  coverUrl: string | null;
  size: string | null;
  fundingStage: string | null;
  recentlyFundedAt: Date | null;
  listedAt: Date | null;
  activeJobs: number;
  _count: { trackedBy: number };
  jobs: { postedAt: Date | null }[];
};

const SORT_OPTIONS: { value: Sort; label: string }[] = [
  { value: "active", label: "Most active" },
  { value: "az", label: "A–Z" },
  { value: "followed", label: "Most followed" },
  { value: "new", label: "New" },
  { value: "raised", label: "Just raised" },
];

const VISIBLE_INDUSTRIES = 12;
const INITIAL_VISIBLE = 24;
const REVEAL_STEP = 24;

function formatFundingStage(stage: string | null): string | null {
  if (!stage) return null;
  const map: Record<string, string> = {
    pre_seed: "Pre-seed",
    seed: "Seed",
    series_a: "Series A",
    series_b: "Series B",
    series_c: "Series C",
    growth: "Growth",
    public: "Public",
  };
  return map[stage] ?? stage;
}

function FilterPill({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "cursor-pointer rounded-full px-3.5 py-1.5 text-[0.8125rem] font-medium transition-colors duration-150",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
        active
          ? "bg-foreground text-background"
          : "bg-muted text-foreground/75 hover:bg-accent hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

export function CompanyBrowser({
  companies,
  trackedMap,
  industries,
  vcs,
  userId,
  initialQ,
  initialIndustry,
  initialVc,
  initialSort,
  connectionCounts = {},
}: {
  companies: Company[];
  trackedMap: Map<string, { id: string }>;
  industries: string[];
  vcs: string[];
  userId: string | null;
  initialQ: string;
  initialIndustry: string;
  initialVc: string;
  initialSort: Sort;
  connectionCounts?: Record<string, number>;
}) {
  const router = useRouter();
  const [q, setQ] = useState(initialQ);
  const [industry, setIndustry] = useState(initialIndustry);
  const [vc, setVc] = useState(initialVc);
  const [sort, setSort] = useState<Sort>(initialSort);
  const [showAllIndustries, setShowAllIndustries] = useState(
    Boolean(initialIndustry && industries.indexOf(initialIndustry) >= VISIBLE_INDUSTRIES),
  );
  // Progressive reveal so a 100-card result isn't a 25,000px mobile scroll.
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE);
  const [isPending, startTransition] = useTransition();
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const didMount = useRef(false);

  function navigate(newQ: string, newIndustry: string, newVc: string, newSort: Sort) {
    const params = new URLSearchParams();
    params.set("view", "browse"); // always preserve browse mode
    if (newQ) params.set("q", newQ);
    if (newIndustry) params.set("industry", newIndustry);
    if (newVc) params.set("vc", newVc);
    if (newSort !== "active") params.set("sort", newSort);
    startTransition(() => {
      router.replace(`/companies?${params.toString()}`, { scroll: false });
    });
  }

  // Instant search: debounce keystrokes instead of requiring a Search button
  useEffect(() => {
    if (!didMount.current) {
      didMount.current = true;
      return;
    }
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => navigate(q, industry, vc, sort), 300);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  // A fresh result set (new search/filter) collapses back to the first page.
  useEffect(() => {
    setVisibleCount(INITIAL_VISIBLE);
  }, [companies]);

  const visibleIndustries = showAllIndustries
    ? industries
    : industries.slice(0, VISIBLE_INDUSTRIES);
  const hiddenCount = industries.length - VISIBLE_INDUSTRIES;

  const visibleCompanies = companies.slice(0, visibleCount);
  const hasMore = companies.length > visibleCount;

  return (
    <div className="space-y-5">
      <div className="space-y-4">
        {/* Search + sort row */}
        <div className="flex gap-2 flex-wrap items-center">
          <div className="relative flex h-11 min-w-56 flex-1 items-center gap-2.5 rounded-full bg-muted pl-4 pr-4">
            <Search className="size-4 shrink-0 text-muted-foreground pointer-events-none" />
            <input
              placeholder="Search companies"
              className="min-w-0 flex-1 bg-transparent text-[0.9375rem] outline-none placeholder:text-muted-foreground"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Search companies"
            />
            {isPending && (
              <Loader2 className="size-4 shrink-0 text-muted-foreground animate-spin" />
            )}
          </div>
          <div
            role="radiogroup"
            aria-label="Sort companies"
            className="flex items-center rounded-full bg-muted p-1"
          >
            {SORT_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                role="radio"
                aria-checked={sort === opt.value}
                onClick={() => {
                  setSort(opt.value);
                  navigate(q, industry, vc, opt.value);
                }}
                className={cn(
                  "cursor-pointer rounded-full px-3.5 py-1.5 text-[0.8125rem] font-semibold transition-colors duration-150",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                  sort === opt.value
                    ? "bg-paper text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* VC filter pills */}
        {vcs.length > 0 && (
          <div className="flex flex-col gap-1.5 sm:flex-row sm:items-baseline sm:gap-3">
            <p className="label-caps text-muted-foreground sm:w-20 shrink-0 sm:pt-2 leading-tight">
              Backed by
            </p>
            <div className="flex flex-wrap gap-1.5">
              {["", ...vcs].map((v) => (
                <FilterPill
                  key={v || "__all__"}
                  active={vc === v}
                  onClick={() => {
                    setVc(v);
                    navigate(q, industry, v, sort);
                  }}
                >
                  {v || "All"}
                </FilterPill>
              ))}
            </div>
          </div>
        )}

        {/* Industry pills — top 12 by company count, rest behind "More" */}
        {industries.length > 0 && (
          <div className="flex flex-col gap-1.5 sm:flex-row sm:items-baseline sm:gap-3">
            <p className="label-caps text-muted-foreground sm:w-20 shrink-0 sm:pt-2 leading-tight">
              Industry
            </p>
            <div className="flex flex-wrap gap-1.5">
              {["", ...visibleIndustries].map((ind) => (
                <FilterPill
                  key={ind || "__all__"}
                  active={industry === ind}
                  onClick={() => {
                    setIndustry(ind);
                    navigate(q, ind, vc, sort);
                  }}
                >
                  {ind || "All"}
                </FilterPill>
              ))}
              {hiddenCount > 0 && (
                <button
                  onClick={() => setShowAllIndustries((s) => !s)}
                  className="cursor-pointer inline-flex items-center gap-0.5 rounded-full px-3 py-1 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors duration-150"
                  aria-expanded={showAllIndustries}
                >
                  {showAllIndustries ? "Less" : `+${hiddenCount} more`}
                  <ChevronDown
                    className={cn("size-3 transition-transform duration-150", showAllIndustries && "rotate-180")}
                  />
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {companies.length === 0 ? (
        <div className="sheet flex flex-col items-center justify-center py-24 gap-3 text-center">
          <Search className="size-5 text-muted-foreground/50" />
          <div className="space-y-1">
            <p className="font-heading text-lg font-bold text-foreground">Nobody by that name on file</p>
            <p className="text-sm text-muted-foreground">Try a different search or clear a filter. Signed in, you can add any company by name.</p>
          </div>
          {(q || industry || vc) && (
            <button
              onClick={() => {
                setQ("");
                setIndustry("");
                setVc("");
                navigate("", "", "", sort);
              }}
              className="cursor-pointer text-xs font-medium text-primary hover:underline underline-offset-2"
            >
              Clear all filters
            </button>
          )}
        </div>
      ) : (
        <>
          <div
            className={cn(
              "grid grid-cols-1 gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 transition-opacity duration-150",
              isPending && "opacity-60",
            )}
          >
            {visibleCompanies.map((company, i) => (
              <CompanyCard
                key={company.id}
                company={company}
                tracked={trackedMap.get(company.id) ?? null}
                userId={userId}
                connectionCount={connectionCounts[company.id] ?? 0}
                eager={i < 4}
              />
            ))}
          </div>
          {hasMore && (
            <div className="flex flex-col items-center gap-2 pt-4">
              <button
                onClick={() => setVisibleCount((c) => c + REVEAL_STEP)}
                className="cursor-pointer rounded-full border border-input bg-paper px-5 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
              >
                Show more companies
              </button>
              <p className="text-xs text-muted-foreground tabular-nums">
                {visibleCompanies.length} of {companies.length}
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function CompanyCard({
  company,
  tracked,
  userId,
  connectionCount = 0,
  eager = false,
}: {
  company: Company;
  tracked: { id: string } | null;
  userId: string | null;
  connectionCount?: number;
  eager?: boolean;
}) {
  const fundingLabel = formatFundingStage(company.fundingStage);
  const badge = isJustRaised(company.recentlyFundedAt)
    ? fundingLabel ? `Raised ${fundingLabel}` : "Just raised"
    : isNewOnCrush(company.listedAt)
      ? "New on Crush"
      : null;
  const meta = [
    connectionCount > 0 ? `${connectionCount} connection${connectionCount === 1 ? "" : "s"}` : null,
    company.industry,
    !badge?.startsWith("Raised") ? fundingLabel : null,
  ].filter(Boolean).join(" · ");

  return (
    <CompanyTile
      company={company}
      openRoles={company.activeJobs}
      meta={meta || null}
      badge={badge}
      follow={{ tracked, userId }}
      eager={eager}
    />
  );
}
