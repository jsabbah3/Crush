"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { SiteNav } from "@/components/site-nav";
import { DashboardNav } from "@/components/nav";

type NavUser = { email: string; name: string | null; avatarUrl: string | null };

/**
 * The header for cached pages, which can't read the session on the server:
 * the public header until the browser finds a session, then the signed-in
 * one, with the profile and unread count filled in from /api/me/nav.
 */
export function AdaptiveNav() {
  const [user, setUser] = useState<NavUser | null>(null);
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    let live = true;
    createClient()
      .auth.getSession()
      .then(({ data: { session } }) => {
        if (!live || !session) return;
        const meta = session.user.user_metadata ?? {};
        setUser({
          email: session.user.email ?? "",
          name: (meta.full_name as string | undefined) ?? (meta.name as string | undefined) ?? null,
          avatarUrl: (meta.avatar_url as string | undefined) ?? null,
        });
        return fetch("/api/me/nav")
          .then((r) => (r.ok ? r.json() : null))
          .then((d: { user: NavUser | null; unreadMatches: number } | null) => {
            if (!live || !d?.user) return;
            setUser(d.user);
            setUnread(d.unreadMatches);
          });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  return user ? <DashboardNav user={user} unreadMatches={unread} /> : <SiteNav user={null} />;
}
