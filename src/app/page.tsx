import { redirect } from "next/navigation";
import { unstable_cache } from "next/cache";
import Link from "next/link";
import { ArrowRight, Search, SlidersHorizontal } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";
import { relevantCompanyWhere } from "@/lib/company-relevance";
import { Button } from "@/components/ui/button";
import { CompanyTile } from "@/components/company-tile";
import { SiteNav } from "@/components/site-nav";
import { Wordmark } from "@/components/brand";
import { signInWithGoogle } from "@/app/actions/auth";
import { listedCollections } from "@/lib/collections";

const STEPS = [
  {
    n: 1,
    title: "Pick your companies",
    body: "The handful you'd genuinely leave for. Ten is plenty. If one isn't on Crush, add it by name and we go find its job board.",
  },
  {
    n: 2,
    title: "Say what you want",
    body: "Your titles, your level, where you'll work. Every new posting is read against that, not against a cloud of keywords.",
  },
  {
    n: 3,
    title: "Get one email",
    body: "We check each company's own job board early every morning. If your role went up, the email is there when you wake up.",
  },
];

// What an inbox full of job-board email actually says.
const JUNK = [
  { from: "JobBoard", text: "127 new jobs for you!" },
  { from: "Careers Digest", text: "Are you still looking?" },
  { from: "JobBoard", text: "Jobs you may be interested in" },
  { from: "Network", text: "A recruiter viewed your profile" },
  { from: "Job Alerts", text: "Top picks this week (43)" },
];

const FAQ = [
  {
    q: "How is this different from LinkedIn alerts?",
    a: "LinkedIn alerts on keywords, across every company that pays to post. Crush watches only the companies you named, reads their own job boards directly, and writes only when the role fits what you told us.",
  },
  {
    q: "How fast will I hear?",
    a: "Boards are checked early every morning, and alerts go out right after. A role posted today is in your inbox by tomorrow morning, usually before it has been picked over.",
  },
  {
    q: "What if my company isn't listed?",
    a: "Add it by name once you're signed in. If it hires through Greenhouse, Lever, Ashby or Gem we pick its roles up automatically. If we can't find its board yet, your list says so instead of leaving you waiting on silence.",
  },
  {
    q: "What does it cost?",
    a: "Nothing right now. Crush is free while we're early.",
  },
];

function roundDown(n: number, to: number): string {
  return `${(Math.floor(n / to) * to).toLocaleString("en-US")}+`;
}

const WEEK_MS = 7 * 86_400_000;
const tileSelect = { id: true, name: true, slug: true, website: true, coverUrl: true, industry: true, headquarters: true } as const;

/**
 * Everything on this page that comes from the database, cached for an hour.
 * None of it is per-visitor.
 */
const getLandingData = unstable_cache(
  async () => {
    const since = new Date(Date.now() - WEEK_MS);
    const hiring = { jobs: { some: { status: "ACTIVE" as const } } };
    const [companyCount, openRoleCount, wallRows, industryRows, collections] = await Promise.all([
      prisma.company.count().catch(() => 0),
      prisma.job.count({ where: { status: "ACTIVE" } }).catch(() => 0),
      // The wall: companies people follow, then whoever is hiring most —
      // covers first, since the wall is pictures.
      prisma.company.findMany({
        where: { AND: [relevantCompanyWhere, hiring, { coverUrl: { not: null } }] },
        orderBy: [{ trackedBy: { _count: "desc" } }, { jobs: { _count: "desc" } }],
        take: 16,
        select: { ...tileSelect, _count: { select: { jobs: { where: { status: "ACTIVE" } } } } },
      }).catch(() => []),
      prisma.company.groupBy({
        by: ["industry"],
        where: { AND: [hiring, { industry: { not: null } }, { coverUrl: { not: null } }] },
        _count: true,
        orderBy: { _count: { industry: "desc" } },
        take: 6,
      }).catch(() => []),
      prisma.collection.findMany({
        where: listedCollections,
        orderBy: { createdAt: "asc" },
        take: 6,
        select: {
          name: true,
          slug: true,
          _count: { select: { companies: true } },
          companies: {
            where: { company: { coverUrl: { not: null } } },
            orderBy: { displayOrder: "asc" },
            take: 4,
            select: { company: { select: { name: true, website: true, coverUrl: true } } },
          },
        },
      }).catch(() => []),
    ]);

    const ids = wallRows.map((c) => c.id);
    const fresh = ids.length
      ? await prisma.job.groupBy({
          by: ["companyId"],
          where: { companyId: { in: ids }, status: "ACTIVE", createdAt: { gte: since } },
          _count: true,
        }).catch(() => [])
      : [];
    const freshBy = new Map(fresh.map((f) => [f.companyId, f._count]));

    // A picture for each category chip: a cover from a company in it.
    const industries = await Promise.all(
      industryRows.map(async (r) => {
        const c = await prisma.company.findFirst({
          where: { industry: r.industry, coverUrl: { not: null }, ...hiring },
          orderBy: { trackedBy: { _count: "desc" } },
          select: { coverUrl: true },
        });
        return { name: r.industry!, cover: c?.coverUrl ?? null };
      }),
    );

    const wall = wallRows.map((c) => ({
      company: { id: c.id, name: c.name, slug: c.slug, website: c.website, coverUrl: c.coverUrl },
      openRoles: c._count.jobs,
      newRoles: freshBy.get(c.id) ?? 0,
      meta: [c.industry, c.headquarters].filter(Boolean).join(" · ") || null,
    }));

    return { companyCount, openRoleCount, wall, industries, collections };
  },
  ["landing-data-v2"],
  { revalidate: 3600 },
);

// Where the collage covers sit around the headline (lg and up only).
const COLLAGE = [
  "left-[1.5%] top-12 w-52 -rotate-2",
  "left-[10%] top-56 w-60 rotate-1",
  "left-[2.5%] top-[25rem] w-44 -rotate-1",
  "right-[1.5%] top-10 w-56 rotate-2",
  "right-[9.5%] top-52 w-60 -rotate-1",
  "right-[2%] top-[24rem] w-48 rotate-1",
];

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>;
}) {
  const { code } = await searchParams;
  if (code) redirect(`/api/auth/callback?code=${code}`);

  const supabase = await createClient();
  const { data: { user: authUser } } = await supabase.auth.getUser();
  if (authUser) redirect("/dashboard");

  const { companyCount, openRoleCount, wall, industries, collections } = await getLandingData();
  const collage = wall.slice(0, COLLAGE.length);
  const chips = [
    { label: "New on Crush", href: "/companies?view=browse&sort=new", cover: wall[1]?.company.coverUrl ?? null },
    { label: "Just raised", href: "/companies?view=browse&sort=raised", cover: wall[2]?.company.coverUrl ?? null },
    ...industries.map((i) => ({
      label: i.name,
      href: `/companies?view=browse&industry=${encodeURIComponent(i.name)}`,
      cover: i.cover,
    })),
  ];

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-background">
      <SiteNav user={null} />

      {/* ── Hero ─────────────────────────────────────────────────────────── */}
      <section className="relative overflow-hidden bg-gradient-to-b from-paper to-background">
        <div aria-hidden className="pointer-events-none absolute inset-0 mx-auto hidden max-w-[1440px] xl:block">
          {collage.map((t, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={t.company.id}
              src={t.company.coverUrl!}
              alt=""
              referrerPolicy="no-referrer"
              className={`animate-rise absolute aspect-[1.91/1] rounded-lg object-cover shadow-[0_12px_32px_-12px_rgb(0_0_0/0.3)] ring-1 ring-black/5 ${COLLAGE[i]}`}
              style={{ animationDelay: `${120 + i * 50}ms` }}
            />
          ))}
        </div>
        <div className="relative mx-auto max-w-[44rem] px-5 pb-16 pt-16 text-center sm:pt-24 lg:pb-20">
          <h1
            className="animate-rise font-heading text-[2.75rem] font-bold leading-[1.02] tracking-[-0.04em] sm:text-[4rem]"
            style={{ fontStretch: "118%" }}
          >
            The roles you want, <span className="text-primary">at the companies</span>{" "}you&apos;d leave for.
          </h1>
          <p className="animate-rise mx-auto mt-6 max-w-[32rem] text-lg leading-relaxed text-muted-foreground" style={{ animationDelay: "60ms" }}>
            Pick your shortlist. Crush reads {companyCount >= 100 ? roundDown(companyCount, 100) : "thousands of"}{" "}company
            job boards every morning and emails you when one of yours opens the job you&apos;re after.
          </p>
          <div className="animate-rise mt-8 flex flex-wrap justify-center gap-2.5" style={{ animationDelay: "120ms" }}>
            <form action={signInWithGoogle}>
              <Button size="lg" type="submit">Start your list</Button>
            </form>
            <Link href="/companies?view=browse">
              <Button size="lg" variant="tonal">Browse companies</Button>
            </Link>
          </div>
        </div>
      </section>

      <div>
      {/* ── Explore bar ─────────────────────────────────────────────────── */}
      <div className="sticky top-16 z-20 bg-background/95 backdrop-blur">
        <div className="mx-auto max-w-[1440px] space-y-3.5 px-4 pt-4 sm:px-7">
          <div className="flex items-center gap-2.5">
            <Link href="/companies?view=browse">
              <Button variant="outline" size="lg" className="hidden sm:inline-flex">
                <SlidersHorizontal />
                Filter
              </Button>
            </Link>
            <form action="/companies" className="flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-full bg-muted pl-4 pr-1.5">
              <input type="hidden" name="view" value="browse" />
              <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <input
                name="q"
                placeholder="Search companies"
                aria-label="Search companies"
                className="min-w-0 flex-1 bg-transparent text-[0.9375rem] outline-none placeholder:text-muted-foreground"
              />
              <span className="hidden items-center gap-0.5 text-sm font-medium text-muted-foreground md:flex">
                <span className="rounded-full bg-paper px-3.5 py-1.5 font-semibold text-foreground shadow-sm">Companies</span>
                <Link href="/collections" className="rounded-full px-3.5 py-1.5 hover:text-foreground">Collections</Link>
              </span>
            </form>
          </div>
          <nav aria-label="Categories" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-4 sm:-mx-7 sm:px-7 [scrollbar-width:none]">
            {chips.map((c) => (
              <Link
                key={c.label}
                href={c.href}
                className="relative flex h-10 min-w-[8.5rem] shrink-0 items-center justify-center overflow-hidden rounded-md bg-foreground px-4 text-sm font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                {c.cover && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={c.cover} alt="" referrerPolicy="no-referrer" loading="lazy" className="absolute inset-0 size-full object-cover blur-[1px] brightness-[0.32] saturate-[0.8]" />
                )}
                <span className="relative">{c.label}</span>
              </Link>
            ))}
          </nav>
        </div>
        <div className="h-px bg-border" />
      </div>

      {/* ── The wall ────────────────────────────────────────────────────── */}
      <section className="mx-auto w-full max-w-[1440px] px-4 pb-16 pt-7 sm:px-7">
        <h2 className="sr-only">Companies on Crush</h2>
        <div className="grid grid-cols-1 gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {wall.map((t, i) => (
            <CompanyTile
              key={t.company.id}
              company={t.company}
              openRoles={t.openRoles}
              newRoles={t.newRoles}
              meta={t.meta}
              follow={{ tracked: null, userId: null }}
              eager={i < 4}
            />
          ))}
        </div>
        <div className="mt-12 flex justify-center">
          <Link href="/companies?view=browse">
            <Button variant="outline" size="lg">
              Browse all{" "}{companyCount >= 100 ? `${roundDown(companyCount, 100)} ` : ""}companies
              <ArrowRight />
            </Button>
          </Link>
        </div>
      </section>

      </div>

      {/* ── Collections ─────────────────────────────────────────────────── */}
      {collections.length > 0 && (
        <section className="border-t border-border bg-paper">
          <div className="mx-auto max-w-[1440px] px-4 py-16 sm:px-7 lg:py-20">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="max-w-xl space-y-2">
                <h2 className="font-heading text-3xl font-bold tracking-[-0.035em] sm:text-4xl">
                  Don&apos;t have a list yet? <span className="text-primary">Borrow one.</span>
                </h2>
                <p className="leading-relaxed text-muted-foreground">
                  Hand-picked sets of companies. Follow a whole one in a click, then drop the ones you wouldn&apos;t
                  really leave for.
                </p>
              </div>
              <Link href="/collections" className="group inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
                All collections
                <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
            </div>

            <ul className="mt-9 grid grid-cols-1 gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
              {collections.map((col) => (
                <li key={col.slug}>
                  <Link href={`/collections/${col.slug}`} className="group flex flex-col gap-2.5 focus-visible:outline-none">
                    <span className="cover-zoom grid aspect-[16/10] grid-cols-2 grid-rows-2 gap-0.5 overflow-hidden rounded-lg bg-muted group-focus-visible:ring-2 group-focus-visible:ring-ring">
                      {col.companies.map(({ company }) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img key={company.name} src={company.coverUrl!} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-full object-cover" />
                      ))}
                    </span>
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="truncate text-[0.9375rem] font-semibold group-hover:underline">{col.name}</span>
                      <span className="shrink-0 text-xs font-semibold text-muted-foreground">{col._count.companies} companies</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* ── How it works ────────────────────────────────────────────────── */}
      <section className="mx-auto w-full max-w-[1440px] px-4 py-16 sm:px-7 lg:py-24">
        <h2 className="max-w-2xl font-heading text-3xl font-bold tracking-[-0.035em] sm:text-[2.75rem] sm:leading-[1.05]">
          Three steps, <span className="text-primary">then we go quiet.</span>
        </h2>
        <ol className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-3">
          {STEPS.map(({ n, title, body }) => (
            <li key={n} className="sheet space-y-3 p-6">
              <span className="flex size-9 items-center justify-center rounded-full bg-primary-soft font-heading text-base font-bold text-primary">
                {n}
              </span>
              <h3 className="text-lg font-semibold">{title}</h3>
              <p className="leading-relaxed text-muted-foreground">{body}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* ── Their inbox vs. ours ────────────────────────────────────────── */}
      <section className="bg-ink-band text-ink-band-foreground">
        <div className="mx-auto grid max-w-[1440px] grid-cols-1 items-center gap-x-16 gap-y-12 px-4 py-16 sm:px-7 lg:grid-cols-2 lg:py-24">
          <div className="space-y-6">
            <h2 className="font-heading text-[2.4rem] font-bold leading-[1.02] tracking-[-0.04em] sm:text-[3.25rem]">
              Job boards send you everything. <span className="text-[oklch(0.72_0.15_268)]">We send one.</span>
            </h2>
            <p className="max-w-[46ch] leading-relaxed text-ink-band-foreground/75">
              You already know the dozen places you&apos;d go. What you don&apos;t know is the morning one of them
              opens your job. That is the only thing Crush tells you.
            </p>
            <form action={signInWithGoogle}>
              <Button size="lg" type="submit">
                Start your list
                <ArrowRight />
              </Button>
            </form>
          </div>

          {/* An inbox: five things you didn't ask for, one you did. */}
          <div aria-hidden className="w-full overflow-hidden rounded-xl bg-white/[0.04] ring-1 ring-white/10">
            <p className="flex justify-between px-5 py-3 text-xs font-semibold text-ink-band-foreground/50">
              <span>Inbox</span>
              <span>6 unread</span>
            </p>
            <ul className="divide-y divide-white/10 border-y border-white/10 text-[0.8125rem]">
              {JUNK.map((j, i) => (
                <li key={i} className="flex gap-4 px-5 py-2.5 text-ink-band-foreground/40">
                  <span className="w-28 shrink-0 truncate">{j.from}</span>
                  <span className="truncate line-through decoration-white/30">{j.text}</span>
                </li>
              ))}
            </ul>
            <div className="m-3 flex items-start gap-3.5 rounded-lg bg-white px-4 py-4 text-foreground">
              <span className="mt-1.5 inline-block size-2.5 shrink-0 rounded-full bg-primary" />
              <span className="min-w-0">
                <span className="block text-xs font-semibold text-muted-foreground">Crush</span>
                <span className="mt-0.5 block text-lg font-semibold leading-tight">Figma just opened your role.</span>
                <span className="mt-1 block text-xs text-muted-foreground">Senior Account Executive · New York</span>
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* ── By the numbers ──────────────────────────────────────────────── */}
      <section className="border-b border-border bg-paper">
        <dl className="mx-auto grid max-w-[1440px] grid-cols-2 gap-x-8 gap-y-10 px-4 py-14 sm:px-7 lg:grid-cols-4">
          {[
            { k: "Companies on Crush", v: companyCount >= 100 ? roundDown(companyCount, 100) : "—" },
            { k: "Roles open today", v: openRoleCount >= 1000 ? roundDown(openRoleCount, 1000) : openRoleCount.toLocaleString("en-US") },
            { k: "Boards checked", v: "Daily" },
            { k: "Emails per match", v: "1" },
          ].map(({ k, v }) => (
            <div key={k} className="flex flex-col-reverse gap-1.5">
              <dd className="font-heading text-4xl font-bold tracking-[-0.04em] sm:text-5xl">{v}</dd>
              <dt className="text-sm font-medium text-muted-foreground">{k}</dt>
            </div>
          ))}
        </dl>
      </section>

      {/* ── Fair questions ──────────────────────────────────────────────── */}
      <section className="mx-auto grid w-full max-w-[1440px] grid-cols-1 gap-x-16 gap-y-8 px-4 py-16 sm:px-7 lg:grid-cols-[0.8fr_1.2fr] lg:py-24">
        <h2 className="font-heading text-3xl font-bold tracking-[-0.035em] sm:text-4xl">Fair questions.</h2>
        <dl className="sheet divide-y divide-border">
          {FAQ.map(({ q, a }) => (
            <div key={q} className="grid gap-x-8 gap-y-2 px-6 py-5 sm:grid-cols-[15rem_1fr]">
              <dt className="font-semibold leading-snug">{q}</dt>
              <dd className="leading-relaxed text-muted-foreground">{a}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* ── Close ───────────────────────────────────────────────────────── */}
      <section className="mx-auto w-full max-w-[1440px] px-4 pb-20 sm:px-7">
        <div className="flex flex-col items-start gap-6 rounded-2xl bg-primary px-6 py-12 text-primary-foreground sm:px-12 sm:py-14 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-3">
            <h2 className="max-w-2xl font-heading text-4xl font-bold leading-[1.02] tracking-[-0.04em] sm:text-5xl">
              You already know who&apos;s on it.
            </h2>
            <p className="max-w-md text-lg leading-relaxed text-primary-foreground/80">
              Write it down. We&apos;ll take it from there.
            </p>
          </div>
          <form action={signInWithGoogle} className="shrink-0">
            <Button size="xl" type="submit" className="bg-white text-foreground hover:bg-white/90">
              Start your list, free
              <ArrowRight />
            </Button>
          </form>
        </div>
      </section>

      {/* ── Footer ──────────────────────────────────────────────────────── */}
      <footer className="mt-auto border-t border-border bg-paper">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-4 py-8 sm:px-7">
          <Wordmark size="sm" />
          <nav className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
            <Link href="/companies?view=browse" className="hover:text-foreground">Companies</Link>
            <Link href="/collections" className="hover:text-foreground">Collections</Link>
            <Link href="/blog" className="hover:text-foreground">Blog</Link>
            <span className="text-xs text-muted-foreground/80">© {new Date().getFullYear()} Crush</span>
          </nav>
        </div>
      </footer>
    </div>
  );
}
