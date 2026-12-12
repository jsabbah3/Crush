import { prisma } from "@/lib/prisma";

/**
 * Company covers: the share image a company already made for its own site
 * (og:image / twitter:image). It is the picture on the company's card — the
 * company's own brand work, not ours. We store the URL and hotlink it; a
 * company with none gets a drawn cover (CompanyCover) instead.
 */

const UA = "Mozilla/5.0 (compatible; CrushBot/1.0; +https://crushco.app)";
const RECHECK_DAYS = 60;

const META = [
  /<meta[^>]+(?:property|name)=["'](?:og:image(?::secure_url|:url)?|twitter:image(?::src)?)["'][^>]*content=["']([^"']+)["']/i,
  /<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["'](?:og:image(?::secure_url|:url)?|twitter:image(?::src)?)["']/i,
];

async function fetchWithTimeout(url: string, init: RequestInit, ms: number) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal, redirect: "follow", headers: { "user-agent": UA, ...init.headers } });
  } finally {
    clearTimeout(t);
  }
}

/** Does this URL serve an image? (HEAD, falling back to a ranged GET.) */
async function isImage(url: string): Promise<boolean> {
  for (const init of [{ method: "HEAD" }, { method: "GET", headers: { range: "bytes=0-1023" } }] as RequestInit[]) {
    try {
      const res = await fetchWithTimeout(url, init, 8000);
      const type = res.headers.get("content-type") ?? "";
      if (res.ok && type.startsWith("image/")) return true;
      if (res.ok && init.method === "GET") return false;
    } catch {
      // try the next method
    }
  }
  return false;
}

/** The share image a company's homepage declares, if it serves one over https. */
export async function findCover(website: string): Promise<string | null> {
  let res: Response;
  try {
    res = await fetchWithTimeout(website.startsWith("http") ? website : `https://${website}`, {}, 10_000);
  } catch {
    return null;
  }
  if (!res.ok || !(res.headers.get("content-type") ?? "").includes("html")) return null;
  const html = (await res.text()).slice(0, 600_000);
  const raw = META.map((re) => html.match(re)?.[1]).find(Boolean);
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw.replace(/&amp;/g, "&").trim(), res.url);
  } catch {
    return null;
  }
  // Pages are served over https; an http image would be blocked as mixed content.
  if (url.protocol === "http:") url.protocol = "https:";
  if (url.protocol !== "https:") return null;
  return (await isImage(url.toString())) ? url.toString() : null;
}

/**
 * Look for covers on companies we can show (a connected board and a website)
 * that we haven't checked lately — never-checked first. Stamps every company
 * it looks at, found or not.
 */
export async function refreshCovers(limit = 60, concurrency = 8) {
  const stale = new Date(Date.now() - RECHECK_DAYS * 86_400_000);
  const queue = await prisma.company.findMany({
    where: {
      website: { not: null },
      sourceType: { not: "manual" },
      OR: [{ coverCheckedAt: null }, { coverCheckedAt: { lt: stale }, coverUrl: null }],
    },
    orderBy: [{ coverCheckedAt: { sort: "asc", nulls: "first" } }, { trackedBy: { _count: "desc" } }],
    take: limit,
    select: { id: true, website: true },
  });
  let found = 0;
  async function work() {
    for (let c = queue.shift(); c; c = queue.shift()) {
      const cover = await findCover(c.website!).catch(() => null);
      if (cover) found++;
      await prisma.company.update({
        where: { id: c.id },
        data: { coverCheckedAt: new Date(), ...(cover ? { coverUrl: cover } : {}) },
      });
    }
  }
  const checked = queue.length;
  await Promise.all(Array.from({ length: concurrency }, work));
  return { checked, found };
}
