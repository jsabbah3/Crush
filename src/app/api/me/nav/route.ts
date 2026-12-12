import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";

/** What the header needs for a signed-in visitor on a cached page. */
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const headers = { "cache-control": "private, no-store" };
  if (!user) return Response.json({ user: null, unreadMatches: 0 }, { headers });

  const [profile, unreadMatches] = await Promise.all([
    prisma.user.findUnique({ where: { id: user.id }, select: { email: true, name: true, avatarUrl: true } }),
    prisma.match.count({
      where: { trackedCompany: { userId: user.id }, seenAt: null, dismissed: false, job: { status: "ACTIVE" } },
    }),
  ]);
  return Response.json(
    { user: profile ?? { email: user.email ?? "", name: null, avatarUrl: null }, unreadMatches },
    { headers },
  );
}
