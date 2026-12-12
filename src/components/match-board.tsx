"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, BriefcaseBusiness, Plus, Users, X } from "lucide-react";
import { toast } from "sonner";
import { CompanyCover } from "@/components/company-cover";
import { CompanyLogo } from "@/components/company-logo";
import { StatusPicker, type AppStatus } from "@/components/status-picker";
import type { GroupItem, GroupJob } from "@/components/company-groups";
import { getJobBrief } from "@/app/actions/jobs";
import { roleKey } from "@/lib/role-key";
import { cn } from "@/lib/utils";

export type CompanyStats = { coverUrl: string | null; open: number; newThisWeek: number };

type Role = {
  key: string;
  lead: GroupItem & { match: NonNullable<GroupItem["match"]> };
  siblingIds: string[];
  alsoIn: string[];
  isNew: boolean;
  at: number;
};

function place(j: GroupJob) {
  if (j.remote && !j.location) return "Remote";
  return j.location ?? (j.remote ? "Remote" : "On-site");
}

function ago(d: Date | number) {
  const days = Math.floor((Date.now() - new Date(d).getTime()) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return `${days}d ago`;
  if (days < 30) return `${Math.floor(days / 7)}w ago`;
  return `${Math.floor(days / 30)}mo ago`;
}

function salary(j: GroupJob) {
  if (!j.salaryMin || !j.salaryMax) return null;
  return `$${Math.round(j.salaryMin / 1000)}k–$${Math.round(j.salaryMax / 1000)}k`;
}

/** Fold postings of one role (several cities) into one row; new first, then newest. */
function toRoles(items: GroupItem[]): Role[] {
  const byKey = new Map<string, Role>();
  for (const it of items) {
    if (!it.match) continue;
    const k = roleKey(it.job.companyId, it.job.title);
    const isNew = it.match.seenAt === null;
    const r = byKey.get(k);
    if (r) {
      r.siblingIds.push(it.match.id);
      const p = place(it.job);
      if (p !== place(r.lead.job) && !r.alsoIn.includes(p)) r.alsoIn.push(p);
      r.isNew ||= isNew;
    } else {
      byKey.set(k, {
        key: k,
        lead: it as Role["lead"],
        siblingIds: [],
        alsoIn: [],
        isNew,
        at: new Date(it.at).getTime(),
      });
    }
  }
  return [...byKey.values()].sort((a, b) => Number(b.isNew) - Number(a.isNew) || b.at - a.at);
}

async function setDismissed(ids: string[], dismissed: boolean) {
  await Promise.all(
    ids.map((matchId) =>
      fetch("/api/matches", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ matchId, dismissed }),
      }),
    ),
  );
}

/**
 * Your matches as a board: the roles down the left, the one you're looking at
 * on the right — cover, the facts, Apply, and the opening of the posting.
 * Below lg the detail opens under the row you tapped.
 */
export function MatchBoard({
  items,
  stats,
  networkByCompanyId = {},
}: {
  items: GroupItem[];
  stats: Record<string, CompanyStats>;
  networkByCompanyId?: Record<string, number>;
}) {
  const all = useMemo(() => toRoles(items), [items]);
  const newCount = all.filter((r) => r.isNew).length;
  const [filter, setFilter] = useState<"new" | "all">(newCount > 0 ? "new" : "all");
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const roles = all.filter((r) => !hidden.has(r.key) && (filter === "all" || r.isNew));
  const [selectedKey, setSelectedKey] = useState<string | null>(roles[0]?.key ?? null);
  const selected = roles.find((r) => r.key === selectedKey) ?? roles[0] ?? null;

  // Description openings, fetched when a role is first opened.
  const [briefs, setBriefs] = useState<Record<string, string[] | undefined>>({});
  const asked = useRef(new Set<string>());
  useEffect(() => {
    const id = selected?.lead.job.id;
    if (!id || asked.current.has(id)) return;
    asked.current.add(id);
    getJobBrief(id)
      .then((paras) => setBriefs((b) => ({ ...b, [id]: paras })))
      .catch(() => setBriefs((b) => ({ ...b, [id]: [] })));
  }, [selected?.lead.job.id]);

  function dismiss(role: Role) {
    const i = roles.findIndex((r) => r.key === role.key);
    const next = roles[i + 1] ?? roles[i - 1] ?? null;
    const ids = [role.lead.match.id, ...role.siblingIds];
    setHidden((h) => new Set(h).add(role.key));
    setSelectedKey(next?.key ?? null);
    void setDismissed(ids, true);
    toast("Not for you — removed", {
      action: {
        label: "Undo",
        onClick: () => {
          setHidden((h) => {
            const n = new Set(h);
            n.delete(role.key);
            return n;
          });
          setSelectedKey(role.key);
          void setDismissed(ids, false);
        },
      },
    });
  }

  const detail = (r: Role) => (
    <RoleDetail
      role={r}
      stats={stats[r.lead.job.companyId]}
      network={networkByCompanyId[r.lead.job.companyId] ?? 0}
      brief={briefs[r.lead.job.id]}
      onDismiss={() => dismiss(r)}
    />
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Show">
        {[
          { key: "new" as const, label: "New", n: all.filter((r) => r.isNew && !hidden.has(r.key)).length },
          { key: "all" as const, label: "All matches", n: all.filter((r) => !hidden.has(r.key)).length },
        ].map((f) => (
          <button
            key={f.key}
            role="radio"
            aria-checked={filter === f.key}
            onClick={() => setFilter(f.key)}
            className={cn(
              "flex cursor-pointer items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition-colors",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
              filter === f.key ? "bg-foreground text-background" : "bg-muted text-foreground/75 hover:bg-accent hover:text-foreground",
            )}
          >
            {f.label}
            <span className={cn("tabular-nums", filter === f.key ? "text-background/60" : "text-muted-foreground")}>{f.n}</span>
          </button>
        ))}
      </div>

      {roles.length === 0 ? (
        <div className="sheet px-6 py-12 text-center">
          <p className="font-heading text-xl font-bold tracking-[-0.03em]">Nothing new since you last looked.</p>
          <p className="mt-2 text-sm text-muted-foreground">
            {all.length - hidden.size > 0 ? (
              <button onClick={() => setFilter("all")} className="cursor-pointer font-semibold text-primary hover:underline">
                See all {all.length - hidden.size} matches
              </button>
            ) : (
              "We check every morning; the next one lands here and in your email."
            )}
          </p>
        </div>
      ) : (
        <div className="sheet overflow-hidden lg:grid lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
          <ol className="divide-y divide-border lg:max-h-[calc(100vh-11rem)] lg:overflow-y-auto lg:border-r lg:border-border">
            {roles.map((r) => {
              const j = r.lead.job;
              const active = selected?.key === r.key;
              return (
                <li key={r.key}>
                  <button
                    type="button"
                    onClick={() => setSelectedKey(active ? null : r.key)}
                    aria-current={active || undefined}
                    className={cn(
                      "flex w-full cursor-pointer items-center gap-3 px-4 py-3.5 text-left transition-colors",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60",
                      active ? "bg-primary-soft/60 shadow-[inset_3px_0_0_var(--primary)]" : "hover:bg-muted/60",
                    )}
                  >
                    <CompanyLogo name={j.company.name} website={j.company.website} size="md" className="size-10 shrink-0 rounded-lg" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[0.9375rem] font-semibold leading-snug">{j.title}</span>
                      <span className="block truncate text-[0.8125rem] text-muted-foreground">
                        {j.company.name} · {place(j)}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      {r.isNew && <span className="tag text-primary">New</span>}
                      <span className="text-xs tabular-nums text-muted-foreground">{ago(r.at)}</span>
                    </span>
                  </button>
                  {active && <div className="border-t border-border lg:hidden">{detail(r)}</div>}
                </li>
              );
            })}
          </ol>
          <div className="hidden lg:block lg:max-h-[calc(100vh-11rem)] lg:overflow-y-auto">
            {selected ? (
              detail(selected)
            ) : (
              <p className="p-10 text-sm text-muted-foreground">Pick a role on the left.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function RoleDetail({
  role,
  stats,
  network,
  brief,
  onDismiss,
}: {
  role: Role;
  stats: CompanyStats | undefined;
  network: number;
  brief: string[] | undefined;
  onDismiss: () => void;
}) {
  const j = role.lead.job;
  const pay = salary(j);
  return (
    <article className="p-4 sm:p-6">
      <div className="relative">
        <CompanyCover
          name={j.company.name}
          website={j.company.website}
          coverUrl={stats?.coverUrl ?? null}
          className="aspect-auto h-40 sm:h-52"
          eager
        />
        <CompanyLogo
          name={j.company.name}
          website={j.company.website}
          size="lg"
          className="absolute -bottom-7 left-5 size-14 rounded-xl border-4 border-paper bg-white shadow-sm"
        />
      </div>

      <div className="mt-10 space-y-1.5">
        <p className="text-sm text-muted-foreground">
          <Link href={`/companies/${j.company.slug}`} className="font-semibold text-foreground hover:underline">
            {j.company.name}
          </Link>
          {" · "}
          {place(j)}
          {j.postedAt && <> · posted {ago(j.postedAt)}</>}
        </p>
        <h2 className="font-heading text-2xl font-bold leading-tight tracking-[-0.035em] sm:text-[1.75rem]">{j.title}</h2>
        {(pay || role.alsoIn.length > 0) && (
          <p className="text-sm text-muted-foreground">
            {pay && <span className="font-semibold text-foreground">{pay}</span>}
            {pay && role.alsoIn.length > 0 && " · "}
            {role.alsoIn.length > 0 && (
              <>
                Also posted for {role.alsoIn.slice(0, 3).join(", ")}
                {role.alsoIn.length > 3 && ` +${role.alsoIn.length - 3} more`}
              </>
            )}
          </p>
        )}
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        {j.url && (
          <a
            href={j.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2"
          >
            Apply on {j.company.name}&apos;s site
            <ArrowUpRight className="size-4" />
          </a>
        )}
        <StatusPicker
          key={role.lead.match.id}
          matchId={role.lead.match.id}
          jobId={j.id}
          initialStatus={role.lead.match.applicationStatus as AppStatus}
        />
        <button
          type="button"
          onClick={onDismiss}
          className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full px-4 text-sm font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
        >
          <X className="size-4" />
          Not for me
        </button>
      </div>

      <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {stats && (
          <div className="rounded-lg bg-muted px-4 py-3">
            <dt className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <BriefcaseBusiness className="size-3.5" /> Open roles
            </dt>
            <dd className="mt-1 font-heading text-xl font-bold tabular-nums">{stats.open.toLocaleString("en-US")}</dd>
          </div>
        )}
        {stats && stats.newThisWeek > 0 && (
          <div className="rounded-lg bg-primary-soft px-4 py-3">
            <dt className="flex items-center gap-1.5 text-xs font-medium text-primary/80">
              <Plus className="size-3.5" /> Posted this week
            </dt>
            <dd className="mt-1 font-heading text-xl font-bold tabular-nums text-primary">{stats.newThisWeek}</dd>
          </div>
        )}
        {network > 0 && (
          <Link href={`/companies/${j.company.slug}#network`} className="rounded-lg bg-muted px-4 py-3 hover:bg-accent">
            <dt className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Users className="size-3.5" /> You know here
            </dt>
            <dd className="mt-1 font-heading text-xl font-bold tabular-nums">{network}</dd>
          </Link>
        )}
      </dl>

      <section className="mt-7 border-t border-border pt-5">
        <h3 className="text-sm font-semibold">From the posting</h3>
        {brief === undefined ? (
          <div className="mt-3 space-y-2" aria-busy>
            {[92, 100, 76].map((w) => (
              <div key={w} className="h-3 animate-pulse rounded bg-muted" style={{ width: `${w}%` }} />
            ))}
          </div>
        ) : brief.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">The board didn&apos;t send a description — it&apos;s on their site.</p>
        ) : (
          <div className="mt-2.5 space-y-2.5 text-[0.9375rem] leading-relaxed text-foreground/80">
            {brief.map((p, i) => (
              <p key={i} className={cn(p.startsWith("• ") && "pl-3 -indent-3")}>{p}</p>
            ))}
            {j.url && (
              <a href={j.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
                Read the full posting <ArrowUpRight className="size-3.5" />
              </a>
            )}
          </div>
        )}
      </section>
    </article>
  );
}
