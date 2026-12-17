import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export type AuthUser = { id: string; email: string | null };

/**
 * The signed-in user, from the session JWT. getClaims() verifies the token's
 * signature locally against the project's published keys (ES256), so a page
 * render costs no round trip to the auth server — getUser() made one per call,
 * and a signed-in navigation used to make three (proxy, layout, page).
 * Wrapped in cache() so a layout and its page share one check per request.
 */
export const getAuthUser = cache(async (): Promise<AuthUser | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) return null;
  return { id: claims.sub, email: (claims.email as string | undefined) ?? null };
});
