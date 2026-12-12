import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Crush's brand kit. The look is a gallery wall of companies: a light ground,
 * white cards, near-black ink and one signal colour, cobalt. Everything here
 * is CSS and type — no image assets — so it themes with the tokens.
 */

/** The mark: a cobalt dot — the one signal Crush ever sends. */
export function Mark({ className }: { className?: string }) {
  return <span aria-hidden className={cn("inline-block size-2 shrink-0 rounded-full bg-primary", className)} />;
}

/** The nameplate: "crush" in lower case, Archivo at its widest. */
export function Wordmark({ className, size = "md" }: { className?: string; size?: "sm" | "md" | "lg" }) {
  const text = { sm: "text-[1.15rem]", md: "text-[1.375rem]", lg: "text-5xl" }[size];
  return (
    <span
      className={cn("inline-flex select-none items-baseline font-heading font-extrabold leading-none tracking-[-0.03em]", text, className)}
      style={{ fontStretch: "125%" }}
    >
      crush
    </span>
  );
}

/** A hairline across the page. */
export function Rule({ className }: { className?: string }) {
  return <div aria-hidden className={cn("rule-double w-full", className)} />;
}

/** A small tinted label. `solid` fills it. */
export function Tag({
  children,
  tone = "red",
  solid = false,
  className,
}: {
  children: ReactNode;
  tone?: "red" | "ink" | "graphite" | "kraft";
  solid?: boolean;
  className?: string;
}) {
  const color = {
    red: "text-primary",
    ink: "text-foreground",
    graphite: "text-graphite",
    kraft: "text-clay",
  }[tone];
  return (
    <span className={cn("tag", color, solid && "tag-solid", className)}>
      {solid ? <span>{children}</span> : children}
    </span>
  );
}

/** A list position: 1, 2 … */
export function Rank({ n, className }: { n: number; className?: string }) {
  return <span className={cn("rank tabular-nums", className)}>{n}</span>;
}

/** Page title block used across the app: a quiet label, then the headline. */
export function PageHeader({
  eyebrow,
  title,
  children,
  action,
  className,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn(className)}>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 space-y-2">
          {eyebrow && <p className="label-caps text-muted-foreground">{eyebrow}</p>}
          <h1 className="font-heading text-[2rem] font-bold leading-[1.05] tracking-[-0.035em] sm:text-[2.6rem]">
            {title}
          </h1>
          {children && <div className="max-w-[60ch] text-sm leading-relaxed text-muted-foreground">{children}</div>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
    </div>
  );
}

/** An empty list: a quiet card saying what will appear here, and how. */
export function EmptyState({
  kicker,
  title,
  children,
  action,
  className,
}: {
  /** A few words of small caps over the title, e.g. "Nothing new today". */
  kicker: string;
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("sheet px-6 py-10 sm:px-10 sm:py-12", className)}>
      <div className="max-w-md space-y-2">
        <p className="label-caps text-muted-foreground">{kicker}</p>
        <p className="font-heading text-2xl font-bold leading-tight tracking-[-0.03em]">{title}</p>
        {children && <p className="leading-relaxed text-muted-foreground">{children}</p>}
      </div>
      {action && <div className="mt-5 flex flex-wrap gap-2">{action}</div>}
    </div>
  );
}
