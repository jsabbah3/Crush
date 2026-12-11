"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { createClient } from "@/lib/supabase/server";
import { trackServerEvent } from "@/lib/analytics-node";
import { backfillMatches } from "@/lib/backfill-matches";
import { ingestCompanyById } from "@/lib/ingestion";
import { connectBoardIfMissing } from "@/lib/board-check";

/**
 * Backfill matches for a user against already-ingested active jobs.
 * Called when a user adds a new role title. (Logic in lib/backfill-matches.)
 */
export async function backfillMatchesForUser(userId: string) {
  // Exported from a "use server" module, so this is a callable endpoint:
  // verify the caller is acting on their own account.
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.id !== userId) return 0;
  return backfillMatches(userId, null);
}

export async function refreshMatches(): Promise<{ created: number }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { created: 0 };
  const created = (await backfillMatches(user.id, null)) ?? 0;
  revalidatePath("/dashboard");
  revalidatePath("/companies");
  return { created };
}


export async function followCompany(
  companyId: string,
  source: "browse" | "collection" | "company_page" | "anon_replay" = "browse",
) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Unauthorized" };

  const priorCount = await prisma.trackedCompany.count({ where: { userId: user.id } });

  // Populate this company's roles now instead of waiting for the daily cron,
  // so a just-followed company shows its openings immediately. Runs BEFORE the
  // user starts tracking it, so the ingest itself creates no matches for them
  // (backfillMatches below handles those, as backfill — no "just opened" email).
  // Best-effort: a slow/failed ATS fetch must not fail the follow. No-op for
  // unsourced companies (ingestCompanyById returns early) — so first, if we
  // don't have their board yet, look for it now rather than leaving the
  // follow pointed at an empty page until some later sweep.
  try {
    await connectBoardIfMissing(companyId);
    await ingestCompanyById(companyId);
  } catch (err) {
    console.error("ingest-on-follow failed", companyId, err);
  }

  await prisma.trackedCompany.upsert({
    where: { userId_companyId: { userId: user.id, companyId } },
    create: { userId: user.id, companyId, keywords: [], jobTypes: [], emailAlerts: true },
    update: {},
  });

  await trackServerEvent(user.id, "company_tracked", { company_id: companyId, source });
  if (priorCount === 0) {
    await trackServerEvent(user.id, "first_company_tracked", { company_id: companyId, source });
  }

  // Backfill matches for jobs already in the DB at this company
  await backfillMatches(user.id, [companyId]);

  revalidatePath("/companies", "page");
  revalidatePath("/dashboard");
  return { success: true };
}

export async function untrackCompany(trackedId: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Unauthorized" };

  const existing = await prisma.trackedCompany.findFirst({
    where: { id: trackedId, userId: user.id },
  });
  if (!existing) return { error: "Not found" };

  await prisma.trackedCompany.delete({ where: { id: trackedId } });

  await trackServerEvent(user.id, "company_untracked", { company_id: existing.companyId });

  revalidatePath("/companies", "page");
  revalidatePath("/dashboard");
  return { success: true };
}

export async function trackCollection(companyIds: string[]) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Unauthorized" };

  for (const companyId of companyIds) {
    await prisma.trackedCompany.upsert({
      where: { userId_companyId: { userId: user.id, companyId } },
      create: { userId: user.id, companyId, keywords: [], jobTypes: [], emailAlerts: true },
      update: {},
    });
  }

  await backfillMatches(user.id, companyIds);

  // A whole list is too many to search inline; find missing boards after the
  // response. Their roles arrive with the next ingest, and the first ingest
  // of a company doesn't alert, so nothing old shows up as "just opened".
  after(async () => {
    for (const id of companyIds) await connectBoardIfMissing(id).catch(() => false);
  });

  revalidatePath("/dashboard");

  revalidatePath("/companies");
  revalidatePath("/collections");
  return { success: true };
}

export async function dismissMatch(matchId: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Unauthorized" };

  const match = await prisma.match.findFirst({
    where: { id: matchId, trackedCompany: { userId: user.id } },
  });
  if (!match) return { error: "Not found" };

  await prisma.match.update({ where: { id: matchId }, data: { dismissed: true } });

  revalidatePath("/dashboard");
  revalidatePath("/companies");
  return { success: true };
}
