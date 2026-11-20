"use server";

import { prisma } from "@/lib/prisma";
import { createClient } from "@/lib/supabase/server";
import { trackServerEvent } from "@/lib/analytics-node";
import { sendConfirmEmail } from "@/lib/collection-email";
import { roleFunctionBySlug } from "@/lib/role-function";

export type SubscribeState = { status: "idle" | "sent" | "subscribed" | "error"; message?: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const RESEND_AFTER_MS = 10 * 60_000;

/**
 * Weekly "new roles at this collection" email, by address alone. A signed-in
 * user's own address is already verified, so it's on immediately; any other
 * address gets a confirm link first (nobody can sign up someone else).
 */
export async function subscribeToCollection(_prev: SubscribeState, form: FormData): Promise<SubscribeState> {
  // Bots fill every field; people never see this one.
  if (form.get("company_url")) return { status: "sent" };

  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const collectionId = String(form.get("collectionId") ?? "");
  const fnRaw = String(form.get("fn") ?? "");
  const roleFunction = fnRaw && roleFunctionBySlug(fnRaw) ? fnRaw : null;
  if (!EMAIL.test(email) || email.length > 200) return { status: "error", message: "That doesn't look like an email address." };

  const collection = await prisma.collection.findUnique({ where: { id: collectionId }, select: { id: true, name: true, slug: true } });
  if (!collection) return { status: "error", message: "Something went wrong — try again." };

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const verified = !!user?.email && user.email.toLowerCase() === email;

  const existing = await prisma.collectionSubscription.findFirst({ where: { email, collectionId, roleFunction } });
  if (existing?.confirmedAt && !existing.unsubscribedAt) return { status: "subscribed" };

  const now = new Date();
  const sub = existing
    ? await prisma.collectionSubscription.update({
        where: { id: existing.id },
        data: { unsubscribedAt: null, confirmedAt: verified ? now : null, ...(existing.unsubscribedAt ? { createdAt: now } : {}) },
      })
    : await prisma.collectionSubscription.create({
        data: { email, collectionId, roleFunction, confirmedAt: verified ? now : null },
      });

  void trackServerEvent(user?.id ?? `collection-sub:${sub.id}`, "collection_email_signup", {
    collection: collection.slug, role_function: roleFunction ?? "all", verified, returning: !!existing,
  });

  if (verified) return { status: "subscribed" };
  // Don't send a pile of confirm emails to one address if the form is re-submitted.
  if (existing && !existing.unsubscribedAt && now.getTime() - existing.createdAt.getTime() < RESEND_AFTER_MS) return { status: "sent" };
  if (existing) await prisma.collectionSubscription.update({ where: { id: sub.id }, data: { createdAt: now } });
  try {
    await sendConfirmEmail({ email, token: sub.token, roleFunction, collection });
  } catch {
    return { status: "error", message: "We couldn't send the email — try again in a minute." };
  }
  return { status: "sent" };
}
