import { getAuthUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { SiteNav } from "@/components/site-nav";
import { DashboardNav } from "@/components/nav";

export default async function BrowseLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const authUser = await getAuthUser();

  if (authUser) {
    const [profile, trackedIds] = await Promise.all([
      prisma.user.findUnique({ where: { id: authUser.id } }),
      prisma.trackedCompany.findMany({
        where: { userId: authUser.id },
        select: { id: true },
      }),
    ]);

    const unreadMatches = trackedIds.length > 0
      ? await prisma.match.findMany({
          where: {
            trackedCompanyId: { in: trackedIds.map((t) => t.id) },
            seenAt: null,
            dismissed: false,
            job: { status: "ACTIVE" },
          },
          select: { id: true },
        }).then((r) => r.length)
      : 0;

    return (
      <div className="min-h-screen bg-background">
        <DashboardNav
          user={profile ?? { email: authUser.email!, name: null, avatarUrl: null }}
          unreadMatches={unreadMatches}
        />
        <main className="mx-auto max-w-6xl px-4 sm:px-6 py-8 sm:py-10">{children}</main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <SiteNav user={null} />
      <main className="mx-auto max-w-6xl px-4 sm:px-6 py-8 sm:py-10">{children}</main>
    </div>
  );
}
