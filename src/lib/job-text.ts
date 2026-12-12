const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘",
  rdquo: "”", ldquo: "“", mdash: "—", ndash: "–", hellip: "…", bull: "•", middot: "·",
};

function decode(s: string): string {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/**
 * A job board's description HTML as plain paragraphs. Greenhouse sends its
 * HTML entity-escaped, so decode once before stripping tags and once after.
 */
export function descriptionParagraphs(html: string, maxChars = 1600): string[] {
  const text = decode(decode(html)
    .replace(/<\s*(script|style)[^>]*>[\s\S]*?<\/\s*\1\s*>/gi, "")
    .replace(/<\s*li[^>]*>/gi, "\n• ")
    .replace(/<\s*(br|\/p|\/div|\/h[1-6]|\/li|\/ul|\/ol)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, ""));
  const paras = text
    .split(/\n+/)
    .map((p) => p.replace(/[ \t ]+/g, " ").trim())
    .filter((p) => p.length > 1);
  const out: string[] = [];
  let used = 0;
  for (const p of paras) {
    if (used + p.length > maxChars) {
      if (used < maxChars * 0.6) out.push(`${p.slice(0, maxChars - used).replace(/\s+\S*$/, "")}…`);
      break;
    }
    out.push(p);
    used += p.length;
  }
  return out;
}
