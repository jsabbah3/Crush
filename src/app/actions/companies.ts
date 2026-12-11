"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { createClient } from "@/lib/supabase/server";
import { findCompanyBoard } from "@/lib/board-check";
import { backfillMatchesForUser } from "./tracking";

const SHARED_HOST = /(^|\.)(linkedin|twitter|x|facebook|instagram|github|medium|crunchbase|angel|wellfound|ycombinator|youtube|linktr|bit|google|apple|notion|webflow|wixsite|substack|jobs\.ashbyhq|boards\.greenhouse|job-boards\.greenhouse|jobs\.lever)\.(com|co|io|site|ee|ly)$/;

function hostOf(url: string | null): string | null {
  if (!url) return null;
  try {
    const h = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
    // A profile on a shared site (linkedin.com/company/…) says nothing about which company.
    return h.includes(".") && !SHARED_HOST.test(h) ? h : null;
  } catch {
    return null;
  }
}

function toSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
}

export type AddCompanyResult =
  | { status: "exists";   companyId: string; slug: string }
  | { status: "added";    companyId: string; slug: string; atsFound: boolean; jobCount: number }
  | { status: "error";    message: string };

export async function addCustomCompany(
  name: string,
  website: string,
): Promise<AddCompanyResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { status: "error", message: "Not logged in" };

  const trimName    = name.trim();
  const trimWebsite = website.trim() || null;
  if (!trimName) return { status: "error", message: "Company name is required" };

  // Normalise website
  let websiteUrl: string | null = trimWebsite;
  if (websiteUrl && !websiteUrl.startsWith("http")) websiteUrl = `https://${websiteUrl}`;

  // Already have it? Same name, or same website under another name
  // ("Temporal" vs "Temporal Technologies") — a second record splits the
  // followers and leaves one copy without the board.
  const host = hostOf(websiteUrl);
  const existing =
    (await prisma.company.findFirst({ where: { name: { equals: trimName, mode: "insensitive" } } })) ??
    (host
      ? await prisma.company.findFirst({
          where: { OR: [{ website: { contains: `//${host}`, mode: "insensitive" } }, { website: { contains: `.${host}`, mode: "insensitive" } }] },
          orderBy: { jobs: { _count: "desc" } },
        })
      : null);
  if (existing) {
    // If this company has no ATS connected, try to detect and wire it up now
    if (!existing.sourceId) {
      const atsMatch = await findCompanyBoard(trimName, websiteUrl ?? existing.website);
      if (atsMatch) {
        await prisma.company.update({
          where: { id: existing.id },
          data: { sourceType: atsMatch.type, sourceId: atsMatch.slug },
        });
        try {
          const { ingestCompanyById } = await import("@/lib/ingestion/index");
          await ingestCompanyById(existing.id);
        } catch {
          // Non-fatal
        }
      }
    }

    // Follow it if not already followed, then return
    await prisma.trackedCompany.upsert({
      where: { userId_companyId: { userId: user.id, companyId: existing.id } },
      create: { userId: user.id, companyId: existing.id, keywords: [], jobTypes: [], emailAlerts: true },
      update: {},
    });
    await backfillMatchesForUser(user.id);
    revalidatePath("/companies");
    revalidatePath("/dashboard");
    return { status: "exists", companyId: existing.id, slug: existing.slug };
  }

  // Detect ATS
  const atsMatch = await findCompanyBoard(trimName, websiteUrl);

  // The board belongs to a company we already have under another name: follow that one.
  const owner = atsMatch && (await prisma.company.findFirst({
    where: { sourceType: atsMatch.type, sourceId: atsMatch.slug },
    select: { id: true, slug: true },
  }));
  if (owner) {
    await prisma.trackedCompany.upsert({
      where: { userId_companyId: { userId: user.id, companyId: owner.id } },
      create: { userId: user.id, companyId: owner.id, keywords: [], jobTypes: [], emailAlerts: true },
      update: {},
    });
    await backfillMatchesForUser(user.id);
    revalidatePath("/companies");
    revalidatePath("/dashboard");
    return { status: "exists", companyId: owner.id, slug: owner.slug };
  }

  // Build unique slug
  const baseSlug = toSlug(trimName);
  let slug = baseSlug;
  let suffix = 2;
  while (await prisma.company.findUnique({ where: { slug } })) {
    slug = `${baseSlug}-${suffix++}`;
  }

  // Create company
  const company = await prisma.company.create({
    data: {
      name:       trimName,
      slug,
      website:    websiteUrl,
      sourceType: atsMatch ? atsMatch.type : "manual",
      sourceId:   atsMatch ? atsMatch.slug : null,
    },
  });

  // Ingest jobs immediately if ATS found
  let jobCount = 0;
  if (atsMatch) {
    try {
      const { ingestCompanyById } = await import("@/lib/ingestion/index");
      const result = await ingestCompanyById(company.id);
      jobCount = result.newJobs;
    } catch {
      // Ingestion failure is non-fatal — company is still created
    }
  }

  // Auto-follow for the user who added it
  await prisma.trackedCompany.create({
    data: { userId: user.id, companyId: company.id, keywords: [], jobTypes: [], emailAlerts: true },
  });

  await backfillMatchesForUser(user.id);
  revalidatePath("/companies");
  revalidatePath("/dashboard");

  return {
    status:   "added",
    companyId: company.id,
    slug,
    atsFound:  !!atsMatch,
    jobCount,
  };
}
