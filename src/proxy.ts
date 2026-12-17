import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Slugs of merged-away companies → where they live now. The company page has
// a loading screen, so a redirect thrown there streams as a 200 with a
// client-side hop; doing it here gives browsers and Google a real 308. The
// table is small and only changes on merges: cached per instance for 10 min.
let moved: { at: number; map: Map<string, string> } | null = null;
async function movedSlugs(): Promise<Map<string, string>> {
  if (moved && Date.now() - moved.at < 600_000) return moved.map;
  const { prisma } = await import("@/lib/prisma");
  const rows = await prisma.companySlugRedirect.findMany({ select: { slug: true, company: { select: { slug: true } } } });
  moved = { at: Date.now(), map: new Map(rows.map((r) => [r.slug, r.company.slug])) };
  return moved.map;
}

export async function proxy(request: NextRequest) {
  const company = request.nextUrl.pathname.match(/^\/companies\/([^/]+)\/?$/);
  if (company) {
    const to = await movedSlugs().then((m) => m.get(decodeURIComponent(company[1]))).catch(() => undefined);
    if (to) {
      const url = request.nextUrl.clone();
      url.pathname = `/companies/${to}`;
      return NextResponse.redirect(url, 308);
    }
  }

  // No Supabase cookie means no session to refresh — the case for crawlers
  // and most first visits. Skip the auth client entirely.
  if (!request.cookies.getAll().some((c) => c.name.startsWith("sb-"))) {
    return NextResponse.next({ request });
  }

  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // Refreshes an expired session; verifies the JWT locally otherwise.
  await supabase.auth.getClaims();

  return supabaseResponse;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
