import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { collectionSubject } from "@/lib/collection-page";

const UUID = /^[0-9a-f-]{36}$/i;

async function unsubscribe(token: string) {
  if (!UUID.test(token)) return null;
  const sub = await prisma.collectionSubscription.findUnique({ where: { token }, include: { collection: { select: { name: true } } } });
  if (!sub) return null;
  if (!sub.unsubscribedAt) await prisma.collectionSubscription.update({ where: { id: sub.id }, data: { unsubscribedAt: new Date() } });
  return sub;
}

/** Link in the email footer. */
export async function GET(request: NextRequest) {
  const sub = await unsubscribe(request.nextUrl.searchParams.get("token") ?? "");
  const msg = sub
    ? `You won't get the weekly email for ${collectionSubject(sub.collection.name)} any more.`
    : "This link is invalid or has expired.";
  return new Response(
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>Unsubscribed — Crush</title></head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f6f1e8;color:#2a2420;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif">
<div style="max-width:420px;padding:32px 24px;text-align:center"><p style="font-family:Georgia,serif;font-size:24px;font-weight:700;margin:0 0 12px">${sub ? "Unsubscribed" : "Hmm."}</p>
<p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#6f665c">${msg.replace(/</g, "&lt;")}</p>
<a href="/collections" style="color:#c94a26;font-weight:600;text-decoration:none">Browse collections →</a></div></body></html>`,
    { status: sub ? 200 : 400, headers: { "content-type": "text/html; charset=utf-8" } },
  );
}

/** One-click unsubscribe from the mail client (RFC 8058 List-Unsubscribe-Post). */
export async function POST(request: NextRequest) {
  await unsubscribe(request.nextUrl.searchParams.get("token") ?? "");
  return new Response(null, { status: 200 });
}
