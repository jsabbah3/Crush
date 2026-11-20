import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { trackServerEvent } from "@/lib/analytics-node";
import { pageUrl } from "@/lib/collection-email";

const UUID = /^[0-9a-f-]{36}$/i;

/** The link in the confirm email: turns the weekly email on, then shows the list. */
export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token") ?? "";
  const sub = UUID.test(token)
    ? await prisma.collectionSubscription.findUnique({ where: { token }, include: { collection: { select: { slug: true } } } })
    : null;
  if (!sub) return Response.redirect(new URL("/collections", request.url), 303);
  if (!sub.confirmedAt || sub.unsubscribedAt) {
    await prisma.collectionSubscription.update({ where: { id: sub.id }, data: { confirmedAt: new Date(), unsubscribedAt: null } });
    await trackServerEvent(`collection-sub:${sub.id}`, "collection_email_confirmed", { collection: sub.collection.slug, role_function: sub.roleFunction ?? "all" });
  }
  return Response.redirect(`${pageUrl(sub.collection.slug, sub.roleFunction)}?subscribed=1`, 303);
}
