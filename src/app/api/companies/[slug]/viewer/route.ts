import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";

/**
 * The signed-in viewer's side of a company page: whether it's on their list,
 * their open matches there, and who they know there. The page itself is
 * cached for everyone; this fills in the personal parts in the browser.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ userId: null, tracked: null, matches: [], network: [] }, { headers: { "cache-control": "private, no-store" } });

  const company = await prisma.company.findUnique({ where: { slug }, select: { id: true, name: true, website: true } });
  if (!company) return Response.json({ error: "Not found" }, { status: 404 });

  const [tracked, network] = await Promise.all([
    prisma.trackedCompany.findFirst({ where: { userId: user.id, companyId: company.id }, select: { id: true } }),
    prisma.linkedInConnection.findMany({
      where: { userId: user.id, companyId: company.id },
      select: { firstName: true, lastName: true, title: true, linkedinUrl: true },
      orderBy: { firstName: "asc" },
      take: 10,
    }),
  ]);

  const matches = tracked
    ? await prisma.match.findMany({
        where: { trackedCompanyId: tracked.id, dismissed: false, job: { status: "ACTIVE" } },
        select: {
          id: true,
          applicationStatus: true,
          job: {
            select: {
              id: true, title: true, type: true, location: true, remote: true,
              salaryMin: true, salaryMax: true, currency: true, url: true, postedAt: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
      })
    : [];

  return Response.json(
    { userId: user.id, tracked, matches, network },
    { headers: { "cache-control": "private, no-store" } },
  );
}
