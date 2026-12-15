import Link from "next/link";
import { ArrowLeft, ArrowRight, ExternalLink, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";
import { cn } from "@/lib/utils";
import { CompanyLogo } from "@/components/company-logo";
import { FollowButton } from "@/components/follow-button";
import { TrackCollectionButton } from "@/components/track-collection-button";
import { CollectionSubscribe } from "@/components/collection-subscribe";
import { collectionSubject, functionCounts, functionCountsByCompany, loadCollection, newRoles, type NewRole } from "@/lib/collection-page";
import { roleKey } from "@/lib/role-key";
import type { RoleFunction } from "@/lib/role-function";

type Collection = NonNullable<Awaited<ReturnType<typeof loadCollection>>>;

function ago(date: Date) {
  const days = Math.floor((Date.now() - date.getTime()) / 86_400_000);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : `${days}d ago`;
}

function NewRoleRow({ role }: { role: NewRole }) {
  const where = role.remote && !role.location ? "Remote" : role.location;
  const title = (
    <span className="text-[15px] font-semibold leading-snug tracking-[-0.008em] transition-colors group-hover/role:text-primary">
      {role.title}
    </span>
  );
  return (
    <li className="grid grid-cols-[auto_1fr] items-start gap-3 py-3 sm:grid-cols-[auto_1fr_auto] sm:items-center">
      <CompanyLogo name={role.company.name} website={role.company.website} size="sm" className="mt-0.5 sm:mt-0" />
      <div className="min-w-0">
        {role.url ? (
          <a href={role.url} target="_blank" rel="noopener" className="group/role rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60">
            {title}
            <ExternalLink className="ml-1 inline size-3 text-muted-foreground opacity-0 transition-opacity group-hover/role:opacity-100" aria-hidden />
          </a>
        ) : title}
        <p className="text-xs text-muted-foreground">
          <Link href={`/companies/${role.company.slug}`} className="font-medium text-foreground/80 hover:text-primary">{role.company.name}</Link>
          {where && <> · {where}</>}
        </p>
      </div>
      <span className="col-start-2 font-mono text-xs tabular-nums text-muted-foreground sm:col-start-auto">{ago(role.createdAt)}</span>
    </li>
  );
}

/**
 * A collection page: every company on the list, or — with `fn` — one kind of
 * role across the whole list (/collections/sequoia/sales), which is what
 * people actually search for. Both lead with what opened this week.
 */
export async function CollectionView({
  collection,
  fn,
  justSubscribed = false,
  page = 1,
}: {
  collection: Collection;
  fn: { slug: RoleFunction; label: string } | null;
  justSubscribed?: boolean;
  /** 1-based page of the company grid. */
  page?: number;
}) {
  const supabase = await createClient();
  const { data: { user: authUser } } = await supabase.auth.getUser();

  const all = collection.companies.map((cc) => cc.company);
  const ids = all.map((c) => c.id);

  const [tracked, kinds, fresh, fnByCompany, fnRoles] = await Promise.all([
    authUser ? prisma.trackedCompany.findMany({ where: { userId: authUser.id }, select: { id: true, companyId: true } }) : [],
    functionCounts(ids),
    newRoles(ids, fn?.slug ?? null, { take: fn ? 30 : 12 }),
    fn ? functionCountsByCompany(ids, fn.slug) : null,
    fn
      ? prisma.job.findMany({
          where: { companyId: { in: ids }, status: "ACTIVE", roleFunction: fn.slug },
          select: { companyId: true, title: true },
          orderBy: { createdAt: "desc" },
        })
      : null,
  ]);

  const trackedMap = new Map(tracked.map((t) => [t.companyId, { id: t.id }]));
  const trackedIds = new Set(tracked.map((t) => t.companyId));

  // On a role-type page: only companies hiring for it, most roles first, each
  // with a few of its titles (one per title — not one per city).
  const titlesByCompany = new Map<string, string[]>();
  if (fnRoles) {
    const seen = new Set<string>();
    for (const j of fnRoles) {
      const k = roleKey(j.companyId, j.title);
      if (seen.has(k)) continue;
      seen.add(k);
      const list = titlesByCompany.get(j.companyId) ?? [];
      list.push(j.title.trim());
      titlesByCompany.set(j.companyId, list);
    }
  }
  const roleCount = (c: (typeof all)[number]) => (fnByCompany ? fnByCompany.get(c.id) ?? 0 : c._count.jobs);
  const companies = fnByCompany
    ? all.filter((c) => roleCount(c) > 0).sort((a, b) => roleCount(b) - roleCount(a))
    : all;

  const totalRoles = fn ? kinds.find((k) => k.slug === fn.slug)?.count ?? 0 : all.reduce((n, c) => n + c._count.jobs, 0);
  const hiring = fn ? companies.length : all.filter((c) => c._count.jobs > 0).length;
  const subject = collectionSubject(collection.name);
  const noun = fn ? `${fn.label.toLowerCase()} roles` : "roles";
  const base = `/collections/${collection.slug}`;

  const rolePills = (
    <>
      {kinds.length > 1 && (
        <nav aria-label="Kind of role" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          {!fn && <h2 className="label-caps mb-2.5 text-muted-foreground">Their open jobs, by kind of role</h2>}
          <ul className="flex gap-1.5 whitespace-nowrap sm:flex-wrap">
            {[{ slug: null, label: "All roles", count: all.reduce((n, c) => n + c._count.jobs, 0) }, ...kinds].map((k) => {
              const active = (fn?.slug ?? null) === k.slug;
              return (
                <li key={k.slug ?? "all"}>
                  <Link
                    href={k.slug ? `${base}/${k.slug}` : base}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "inline-flex items-center gap-1.5 border px-3 py-1.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                      active
                        ? "border-foreground bg-foreground text-background"
                        : "border-foreground/20 text-foreground/80 hover:border-foreground/50 hover:text-foreground",
                    )}
                  >
                    {k.label}
                    <span className={cn("font-mono text-[11px] tabular-nums", active ? "text-background/70" : "text-muted-foreground")}>
                      {k.count.toLocaleString()}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}

    </>
  );
  const subscribe = (
    <>
      <CollectionSubscribe
        collectionId={collection.id}
        fn={fn?.slug ?? null}
        what={`new ${noun} at ${subject}`}
        defaultEmail={authUser?.email}
        justConfirmed={justSubscribed}
      />

    </>
  );
  const freshRoles = (
    <>
      {fresh.roles.length > 0 && (
        <section aria-labelledby="new-this-week" className="space-y-2">
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="new-this-week" className="font-heading text-xl font-bold tracking-[-0.01em]">New this week</h2>
            <span className="font-mono text-xs tabular-nums text-muted-foreground">
              {fresh.total > fresh.roles.length ? `latest ${fresh.roles.length} of ${fresh.total}` : `${fresh.total} new`}
            </span>
          </div>
          <ul className="divide-y divide-border/70 border-y border-border/70">
            {fresh.roles.map((r) => <NewRoleRow key={r.id} role={r} />)}
          </ul>
        </section>
      )}

    </>
  );
  // Big collections (VC portfolios run to hundreds) page the company grid.
  const pages = Math.max(1, Math.ceil(companies.length / COMPANIES_PER_PAGE));
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  const first = (current - 1) * COMPANIES_PER_PAGE;
  const pageCompanies = companies.slice(first, first + COMPANIES_PER_PAGE);
  const pageHref = (n: number) => `${fn ? `${base}/${fn.slug}` : base}${n > 1 ? `?page=${n}` : ""}#companies`;

  const companyGrid = (
    <>
      <section id="companies" aria-labelledby="companies-heading" className="scroll-mt-20 space-y-3">
        <h2 id="companies-heading" className="font-heading text-xl font-bold tracking-[-0.01em]">
          {fn ? `Companies hiring for ${fn.label.toLowerCase()}` : `The ${all.length} companies`}
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {pageCompanies.map((company) => {
            const tc = trackedMap.get(company.id) ?? null;
            const n = roleCount(company);
            const titles = titlesByCompany.get(company.id) ?? [];
            return (
              <div
                key={company.id}
                className="flex flex-col gap-3 border border-border bg-card p-5 transition-[border-color,box-shadow,transform] duration-200 ease-[var(--ease-settle)] hover:-translate-x-0.5 hover:-translate-y-0.5 hover:border-foreground hover:shadow-[4px_4px_0_-1px_var(--foreground)]"
              >
                <div className="flex items-start gap-3">
                  <CompanyLogo name={company.name} website={company.website} size="md" className="shrink-0" />
                  <div className="flex-1 min-w-0 space-y-0.5">
                    <Link
                      href={`/companies/${company.slug}`}
                      className="font-semibold text-sm leading-snug hover:text-primary transition-colors rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                    >
                      {company.name}
                    </Link>
                    {company.industry && <p className="text-xs text-muted-foreground">{company.industry}</p>}
                  </div>
                </div>

                {fn && titles.length > 0 ? (
                  <ul className="space-y-1 text-xs leading-snug text-foreground/85">
                    {titles.slice(0, 3).map((t) => <li key={t} className="truncate">{t}</li>)}
                    {titles.length > 3 && <li className="text-muted-foreground">+ {titles.length - 3} more</li>}
                  </ul>
                ) : (
                  company.description && (
                    <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2">{company.description}</p>
                  )
                )}

                <div className="flex items-center justify-between mt-auto pt-1">
                  <span className="font-mono text-xs text-muted-foreground tabular-nums">
                    {n > 0 ? (
                      <Link href={`/companies/${company.slug}`} className="text-foreground hover:text-primary transition-colors">
                        {n} open {fn ? fn.label.toLowerCase() + " " : ""}{n === 1 ? "role" : "roles"}
                      </Link>
                    ) : (
                      "No open roles"
                    )}
                    {company._count.trackedBy > 0 && (
                      <span className="inline-flex items-center gap-1">
                        {" · "}
                        <Users className="size-3" />
                        {company._count.trackedBy.toLocaleString()}
                      </span>
                    )}
                  </span>
                  <FollowButton
                    company={{ id: company.id, name: company.name }}
                    tracked={tc}
                    userId={authUser?.id ?? null}
                    size="sm"
                    tone="quiet"
                  />
                </div>
              </div>
            );
          })}
        </div>
        {pages > 1 && (
          <Pager current={current} pages={pages} href={pageHref} from={first + 1} to={first + pageCompanies.length} total={companies.length} />
        )}
      </section>
    </>
  );

  return (
    <div className="space-y-8">
      <Link
        href={fn ? base : "/collections"}
        className="group inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
      >
        <ArrowLeft className="size-3.5 transition-transform duration-[var(--dur-fast)] group-hover:-translate-x-0.5" />
        {fn ? collection.name : "Collections"}
      </Link>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1.5">
          <h1 className="font-heading text-[2rem] font-extrabold leading-[1.05] tracking-[-0.02em] sm:text-[2.5rem] text-balance">
            {fn ? `${fn.label} jobs at ${subject}` : collection.name}
          </h1>
          {fn ? (
            <p className="text-sm text-muted-foreground max-w-[62ch] leading-relaxed">
              Every open {fn.label.toLowerCase()} role at the {all.length} companies in {collection.name}, read straight
              from their job boards and checked daily.
            </p>
          ) : (
            collection.description && (
              <p className="text-sm text-muted-foreground max-w-[62ch] leading-relaxed">{collection.description}</p>
            )
          )}
          <p className="font-mono text-xs text-muted-foreground tabular-nums">
            {fn ? (
              <>{totalRoles.toLocaleString()} open {noun} · {hiring} {hiring === 1 ? "company" : "companies"} hiring</>
            ) : (
              <>
                {all.length} {all.length === 1 ? "company" : "companies"}
                {totalRoles > 0 && <> · {hiring} hiring · {totalRoles.toLocaleString()} open {totalRoles === 1 ? "role" : "roles"}</>}
              </>
            )}
            {fresh.total > 0 && <> · <span className="font-semibold text-primary">{fresh.total} new this week</span></>}
          </p>
        </div>

        <TrackCollectionButton
          companies={companies.map((c) => ({ id: c.id, name: c.name }))}
          trackedIds={trackedIds}
          userId={authUser?.id ?? null}
        />
      </div>

      {/* A role-type page leads with the roles; the collection itself with its companies. */}
      {fn ? (
        <>{rolePills}{subscribe}{freshRoles}{companyGrid}</>
      ) : (
        <>{companyGrid}{rolePills}{subscribe}</>
      )}
    </div>
  );
}

const COMPANIES_PER_PAGE = 30;

/** Pages to show: first, last, and the current one with a neighbour each side. */
function pageList(current: number, pages: number): (number | "…")[] {
  const keep = new Set([1, pages, current - 1, current, current + 1].filter((n) => n >= 1 && n <= pages));
  const out: (number | "…")[] = [];
  let prev = 0;
  for (const n of [...keep].sort((a, b) => a - b)) {
    if (n - prev > 1) out.push("…");
    out.push(n);
    prev = n;
  }
  return out;
}

function Pager({
  current,
  pages,
  href,
  from,
  to,
  total,
}: {
  current: number;
  pages: number;
  href: (n: number) => string;
  from: number;
  to: number;
  total: number;
}) {
  const cell =
    "inline-flex h-8 min-w-8 items-center justify-center border px-2.5 font-mono text-xs tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60";
  const idle = "border-foreground/20 text-foreground/80 hover:border-foreground/50 hover:text-foreground";
  return (
    <nav aria-label="Pages of companies" className="flex flex-col items-center gap-3 pt-4 sm:flex-row sm:justify-between">
      <p className="font-mono text-xs tabular-nums text-muted-foreground">
        {from}–{to} of {total}
      </p>
      <ul className="flex items-center gap-1.5">
        <li>
          {current > 1 ? (
            <Link href={href(current - 1)} rel="prev" className={cn(cell, idle)} aria-label="Previous page">
              <ArrowLeft className="size-3.5" />
            </Link>
          ) : (
            <span className={cn(cell, "border-foreground/10 text-muted-foreground/40")} aria-hidden="true">
              <ArrowLeft className="size-3.5" />
            </span>
          )}
        </li>
        {pageList(current, pages).map((n, i) =>
          n === "…" ? (
            <li key={`gap-${i}`} className="px-1 font-mono text-xs text-muted-foreground">…</li>
          ) : (
            <li key={n}>
              <Link
                href={href(n)}
                aria-current={n === current ? "page" : undefined}
                className={cn(cell, n === current ? "border-foreground bg-foreground text-background" : idle)}
              >
                {n}
              </Link>
            </li>
          ),
        )}
        <li>
          {current < pages ? (
            <Link href={href(current + 1)} rel="next" className={cn(cell, idle)} aria-label="Next page">
              <ArrowRight className="size-3.5" />
            </Link>
          ) : (
            <span className={cn(cell, "border-foreground/10 text-muted-foreground/40")} aria-hidden="true">
              <ArrowRight className="size-3.5" />
            </span>
          )}
        </li>
      </ul>
    </nav>
  );
}
