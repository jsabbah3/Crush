"use client";

import { createContext, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { Users } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { FollowButton } from "@/components/follow-button";
import { JobCard } from "@/components/job-card";
import { Tag } from "@/components/brand";

/**
 * The personal parts of a company page. The page is cached and the same for
 * everyone; once in the browser, a signed-in visitor's own view — on their
 * list or not, their matches, who they know there — loads from
 * /api/companies/[slug]/viewer.
 */

type Match = {
  id: string;
  applicationStatus: string;
  job: {
    id: string; title: string; type: string; location: string | null; remote: boolean;
    salaryMin: number | null; salaryMax: number | null; currency: string; url: string | null;
    postedAt: string | null;
  };
};
type Person = { firstName: string; lastName: string; title: string | null; linkedinUrl: string | null };
type Viewer = {
  /** false until we know whether anyone is signed in. */
  ready: boolean;
  userId: string | null;
  tracked: { id: string } | null;
  matches: Match[];
  network: Person[];
};

const EMPTY: Viewer = { ready: false, userId: null, tracked: null, matches: [], network: [] };
const ViewerContext = createContext<Viewer>(EMPTY);
export const useViewer = () => useContext(ViewerContext);

export function CompanyViewerProvider({ slug, children }: { slug: string; children: React.ReactNode }) {
  const [viewer, setViewer] = useState<Viewer>(EMPTY);

  // Bumped when a follow/unfollow happens on this page, to reload the viewer.
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const bump = () => setVersion((n) => n + 1);
    window.addEventListener("crush:tracking-changed", bump);
    return () => window.removeEventListener("crush:tracking-changed", bump);
  }, []);

  useEffect(() => {
    let live = true;
    createClient()
      .auth.getSession()
      .then(async ({ data: { session } }) => {
        if (!session) return { ...EMPTY, ready: true };
        const res = await fetch(`/api/companies/${encodeURIComponent(slug)}/viewer`);
        if (!res.ok) return { ...EMPTY, ready: true, userId: session.user.id };
        const d = (await res.json()) as Omit<Viewer, "ready">;
        return { ...d, ready: true };
      })
      .catch(() => ({ ...EMPTY, ready: true }))
      .then((v) => {
        if (live) setViewer(v);
      });
    return () => {
      live = false;
    };
  }, [slug, version]);

  return <ViewerContext.Provider value={viewer}>{children}</ViewerContext.Provider>;
}

/** Add-to-list, with the line beside it that depends on whether it's on your list. */
export function ViewerFollow({
  company,
  boardConnected,
}: {
  company: { id: string; name: string };
  boardConnected: boolean;
}) {
  const v = useViewer();
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1">
      {/* Remount once the viewer is known so the button starts from the right state. */}
      <FollowButton key={v.tracked?.id ?? (v.ready ? "none" : "pending")} company={company} tracked={v.tracked} userId={v.userId} size="default" />
      {v.tracked && <Tag tone="ink">On your list</Tag>}
      <p className="text-sm text-muted-foreground">
        {v.tracked ? (
          <>
            New roles are read against your{" "}
            <a href="/dashboard" className="font-medium text-primary hover:underline">
              saved roles
            </a>
            .
          </>
        ) : boardConnected ? (
          <>One email, the day your role opens here. Nothing else.</>
        ) : (
          <>Add it to your list. We&apos;ll start writing once their board is connected.</>
        )}
      </p>
    </div>
  );
}

export function ViewerMatches({ company }: { company: { name: string; slug: string; website: string | null } }) {
  const { matches } = useViewer();
  if (matches.length === 0) return null;
  return (
    <section className="space-y-3">
      <h2 className="flex items-baseline gap-2 font-heading text-2xl font-bold tracking-[-0.03em]">
        Your matches
        <span className="text-sm font-semibold tabular-nums text-muted-foreground">{matches.length}</span>
      </h2>
      <div className="space-y-3">
        {matches.map((m) => (
          <JobCard
            key={m.id}
            job={{ ...m.job, postedAt: m.job.postedAt ? new Date(m.job.postedAt) : null, company }}
            matchId={m.id}
            applicationStatus={m.applicationStatus}
            hideCompany
          />
        ))}
      </div>
    </section>
  );
}

export function ViewerNetwork() {
  const { network } = useViewer();
  if (network.length === 0) return null;
  return (
    <div id="network" className="scroll-mt-20 space-y-2.5">
      <h2 className="label-caps flex items-center gap-1.5 text-muted-foreground">
        <Users className="size-3.5" />
        {network.length === 1 ? "You know 1 person here" : `You know ${network.length} people here`}
      </h2>
      <div className="space-y-1.5">
        {network.map((c, i) => {
          const inner = (
            <>
              <span className="truncate font-medium">{c.firstName} {c.lastName}</span>
              {c.title && <span className="truncate text-xs text-muted-foreground">{c.title}</span>}
            </>
          );
          return c.linkedinUrl ? (
            <a
              key={i}
              href={c.linkedinUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex flex-col rounded-lg border bg-card px-3 py-2 text-sm transition-colors hover:border-foreground/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
            >
              {inner}
            </a>
          ) : (
            <div key={i} className="flex flex-col rounded-lg border bg-card px-3 py-2 text-sm">
              {inner}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * A company with no public signal (no job board, tags or industry) is only
 * shown to people who already have it on their list.
 */
export function PrivateCompanyGate({ name, children }: { name: string; children: React.ReactNode }) {
  const v = useViewer();
  if (!v.ready) return null;
  if (v.tracked) return <>{children}</>;
  return (
    <div className="sheet mx-auto max-w-xl px-6 py-12 text-center">
      <p className="font-heading text-2xl font-bold tracking-[-0.03em]">This page isn&apos;t public.</p>
      <p className="mt-2 text-sm text-muted-foreground">
        {name} is only visible to people who have it on their list.{" "}
        <Link href="/companies" className="font-semibold text-primary hover:underline">Browse companies</Link>
      </p>
    </div>
  );
}
