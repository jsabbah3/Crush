/**
 * "New roles at <collection>" by email: the confirm-your-address email, and
 * the weekly send. Subscriptions are by email alone (no account), so nothing
 * goes out until the address is confirmed by its owner.
 */
import { Resend } from "resend";
import { prisma } from "@/lib/prisma";
import { trackServerEvent } from "@/lib/analytics-node";
import { collectionSubject, newRoles, type NewRole, windowStart } from "@/lib/collection-page";
import { roleFunctionBySlug, type RoleFunction } from "@/lib/role-function";

const APP_URL = process.env.APP_URL ?? "https://crushco.app";
const FROM = "Crush <weekly@crushco.app>";
const BATCH = 100; // Resend's batch limit

let _resend: Resend | null = null;
const resend = () => (_resend ??= new Resend(process.env.RESEND_API_KEY));

const C = { bg: "#f6f1e8", paper: "#fcf9f3", ink: "#2a2420", muted: "#6f665c", rule: "#ddd3c4", accent: "#c94a26" };

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** "sales roles" / "roles" */
function rolesNoun(fn: string | null, n = 2) {
  const f = fn ? roleFunctionBySlug(fn) : null;
  const word = n === 1 ? "role" : "roles";
  return f ? `${f.label.toLowerCase()} ${word}` : word;
}

export function pageUrl(slug: string, fn: string | null) {
  return `${APP_URL}/collections/${slug}${fn ? `/${fn}` : ""}`;
}

function shell(body: string, footer: string) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/></head>
<body style="margin:0;padding:0;background:${C.bg}">
<div style="max-width:560px;margin:0 auto;padding:36px 22px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:${C.ink};-webkit-font-smoothing:antialiased">
  <p style="margin:0 0 28px;font-family:Georgia,'Times New Roman',serif;font-size:20px;font-weight:700;letter-spacing:-0.01em;color:${C.ink}">Crush<span style="color:${C.accent}">.</span></p>
  ${body}
  <div style="margin-top:36px;padding-top:16px;border-top:1px solid ${C.rule};font-size:12px;line-height:1.6;color:${C.muted}">${footer}</div>
</div></body></html>`;
}

const button = (href: string, label: string) =>
  `<a href="${href}" style="display:inline-block;padding:11px 20px;background:${C.ink};color:${C.paper};font-size:14px;font-weight:600;text-decoration:none;border-radius:6px">${label}</a>`;

export async function sendConfirmEmail(sub: { email: string; token: string; roleFunction: string | null; collection: { name: string } }) {
  const what = `new ${rolesNoun(sub.roleFunction)} at ${collectionSubject(sub.collection.name)}`;
  const confirm = `${APP_URL}/api/collection-email/confirm?token=${sub.token}`;
  const html = shell(
    `<h1 style="margin:0 0 10px;font-family:Georgia,'Times New Roman',serif;font-size:26px;line-height:1.2;font-weight:700">Confirm your weekly email</h1>
     <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:${C.muted}">Every Monday: ${esc(what)}, the week they open. One click and you're on the list.</p>
     ${button(confirm, "Yes, send it weekly")}`,
    `Someone (hopefully you) asked for this at crushco.app. If it wasn't you, ignore this email and you'll hear nothing more.`,
  );
  await resend().emails.send({ from: FROM, to: sub.email, subject: `Confirm: ${what}`, html });
}

function roleRow(r: NewRole) {
  const where = r.remote && !r.location ? "Remote" : r.remote ? `${r.location} · Remote OK` : (r.location ?? "");
  const href = r.url ?? `${APP_URL}/companies/${r.company.slug}`;
  return `<tr><td style="padding:12px 0;border-bottom:1px solid ${C.rule}">
    <a href="${href}" style="font-size:15px;font-weight:600;line-height:1.35;color:${C.ink};text-decoration:none">${esc(r.title)}</a><br/>
    <span style="font-size:13px;color:${C.muted}"><a href="${APP_URL}/companies/${r.company.slug}" style="color:${C.muted};text-decoration:none">${esc(r.company.name)}</a>${where ? ` · ${esc(where)}` : ""}</span>
  </td></tr>`;
}

const SHOW = 25;

function digestHtml(p: { collection: { name: string; slug: string }; fn: string | null; roles: NewRole[]; total: number; token: string }) {
  const subject = collectionSubject(p.collection.name);
  const page = pageUrl(p.collection.slug, p.fn);
  const unsub = `${APP_URL}/api/collection-email/unsubscribe?token=${p.token}`;
  const more = p.total - p.roles.length;
  return shell(
    `<p style="margin:0 0 6px;font-size:12px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:${C.accent}">This week</p>
     <h1 style="margin:0 0 6px;font-family:Georgia,'Times New Roman',serif;font-size:26px;line-height:1.2;font-weight:700">${p.total} new ${esc(rolesNoun(p.fn, p.total))} at ${esc(subject)}</h1>
     <p style="margin:0 0 18px;font-size:14px;color:${C.muted}">Opened in the last 7 days, newest first.</p>
     <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border-top:1px solid ${C.rule}">${p.roles.map(roleRow).join("")}</table>
     <p style="margin:24px 0 0">${button(page, more > 0 ? `See all ${p.total} →` : "See the whole list →")}</p>`,
    `You asked for new ${esc(rolesNoun(p.fn))} at ${esc(subject)} every week. <a href="${unsub}" style="color:${C.muted}">Unsubscribe</a>`,
  );
}

/**
 * The Monday send. One email per confirmed subscription that has something
 * new; nothing on a quiet week. Safe to re-run: a subscription already sent
 * in the last 6 days is skipped.
 */
export async function sendCollectionDigests(): Promise<{ sent: number; quiet: number; errors: number }> {
  const since = windowStart();
  const subs = await prisma.collectionSubscription.findMany({
    where: {
      confirmedAt: { not: null },
      unsubscribedAt: null,
      OR: [{ lastSentAt: null }, { lastSentAt: { lt: windowStart(6) } }],
    },
    include: { collection: { select: { id: true, name: true, slug: true, companies: { select: { companyId: true } } } } },
  });

  // Everyone on the same list and kind of role gets the same email body.
  const cache = new Map<string, Awaited<ReturnType<typeof newRoles>>>();
  type Email = { from: string; to: string; subject: string; html: string; headers: Record<string, string> };
  const out: { subId: string; collectionSlug: string; fn: string | null; total: number; payload: Email }[] = [];
  let quiet = 0;
  for (const s of subs) {
    const key = `${s.collectionId}:${s.roleFunction ?? ""}`;
    if (!cache.has(key)) {
      cache.set(key, await newRoles(s.collection.companies.map((c) => c.companyId), s.roleFunction as RoleFunction | null, { since, take: SHOW }));
    }
    const { roles, total } = cache.get(key)!;
    if (total === 0) { quiet++; continue; }
    const unsub = `${APP_URL}/api/collection-email/unsubscribe?token=${s.token}`;
    out.push({
      subId: s.id, collectionSlug: s.collection.slug, fn: s.roleFunction, total,
      payload: {
        from: FROM,
        to: s.email,
        subject: `${total} new ${rolesNoun(s.roleFunction, total)} at ${collectionSubject(s.collection.name)}`,
        html: digestHtml({ collection: s.collection, fn: s.roleFunction, roles, total, token: s.token }),
        headers: { "List-Unsubscribe": `<${unsub}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
      },
    });
  }

  let sent = 0, errors = 0;
  for (let i = 0; i < out.length; i += BATCH) {
    const chunk = out.slice(i, i + BATCH);
    const { error } = await resend().batch.send(chunk.map((c) => c.payload));
    if (error) { errors += chunk.length; continue; }
    sent += chunk.length;
    await prisma.collectionSubscription.updateMany({ where: { id: { in: chunk.map((c) => c.subId) } }, data: { lastSentAt: new Date() } });
    await Promise.all(chunk.map((c) =>
      // Keyed by subscription, not address: no email addresses into analytics.
      trackServerEvent(`collection-sub:${c.subId}`, "collection_digest_sent", { collection: c.collectionSlug, role_function: c.fn ?? "all", new_roles: c.total }),
    ));
  }
  return { sent, quiet, errors };
}
