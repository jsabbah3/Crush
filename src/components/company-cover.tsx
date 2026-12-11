"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

function domainOf(website: string | null): string | null {
  if (!website) return null;
  try {
    return new URL(website).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

// Drawn covers for companies without a share image: four quiet grounds,
// picked from the name so a company always gets the same one.
const GROUNDS = [
  "bg-[oklch(0.93_0.004_100)] text-foreground",
  "bg-[oklch(0.9_0.012_255)] text-foreground",
  "bg-[oklch(0.22_0_0)] text-white",
  "bg-primary-soft text-primary",
];

function groundFor(name: string) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return GROUNDS[h % GROUNDS.length];
}

/**
 * A company's cover: its own share image (og:image), or — when it has none or
 * the image fails — its logo on a plain ground with its name set wide.
 */
export function CompanyCover({
  name,
  website,
  coverUrl,
  className,
  eager = false,
}: {
  name: string;
  website: string | null;
  coverUrl: string | null;
  className?: string;
  /** Above the fold: load now instead of lazily. */
  eager?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const domain = domainOf(website);
  const showImage = coverUrl && !failed;

  return (
    <span
      className={cn(
        "cover-zoom relative block aspect-[1.91/1] overflow-hidden rounded-lg bg-muted",
        !showImage && groundFor(name),
        className,
      )}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={coverUrl}
          alt=""
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="absolute inset-0 size-full object-cover"
        />
      ) : (
        <span className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-4">
          {domain && !logoFailed && (
            <span className="paper-light tile flex size-14 items-center justify-center p-2 shadow-sm">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`https://www.google.com/s2/favicons?domain=${domain}&sz=128`}
                alt=""
                loading="lazy"
                onError={() => setLogoFailed(true)}
                className="size-full object-contain"
              />
            </span>
          )}
          <span
            className="max-w-full truncate font-heading text-xl font-bold tracking-[-0.03em]"
            style={{ fontStretch: "120%" }}
          >
            {name}
          </span>
        </span>
      )}
    </span>
  );
}
