"use client";

import { useActionState } from "react";
import { Check, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { subscribeToCollection, type SubscribeState } from "@/app/actions/collection-email";

/**
 * "Every Monday: new sales roles at Sequoia portfolio companies." Email only —
 * no account, no onboarding — so it's the lightest way to stay on a list.
 */
export function CollectionSubscribe({
  collectionId,
  fn,
  what,
  defaultEmail,
  justConfirmed = false,
}: {
  collectionId: string;
  fn: string | null;
  /** "new sales roles at Sequoia portfolio companies" */
  what: string;
  defaultEmail?: string | null;
  justConfirmed?: boolean;
}) {
  const [state, action, pending] = useActionState<SubscribeState, FormData>(subscribeToCollection, { status: "idle" });
  const done = justConfirmed || state.status === "subscribed";

  return (
    <section
      aria-label="Weekly email"
      className="border-y border-foreground/15 bg-paper px-4 py-4 sm:flex sm:items-center sm:gap-6 sm:px-5"
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <Mail className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
        <p className="text-sm leading-relaxed">
          <span className="font-semibold">Every Monday:</span>{" "}
          <span className="text-muted-foreground">{what}, the week they open.</span>
        </p>
      </div>

      {done ? (
        <p className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-foreground sm:mt-0">
          <Check className="size-4 text-primary" aria-hidden /> You&apos;re on the list
        </p>
      ) : state.status === "sent" ? (
        <p className="mt-3 text-sm font-semibold sm:mt-0" role="status">
          Check your inbox to confirm.
        </p>
      ) : (
        <form action={action} className="mt-3 flex w-full gap-2 sm:mt-0 sm:w-auto">
          <input type="hidden" name="collectionId" value={collectionId} />
          <input type="hidden" name="fn" value={fn ?? ""} />
          {/* honeypot */}
          <input type="text" name="company_url" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
          <label className="sr-only" htmlFor={`sub-${collectionId}-${fn ?? "all"}`}>Email address</label>
          <input
            id={`sub-${collectionId}-${fn ?? "all"}`}
            name="email"
            type="email"
            required
            defaultValue={defaultEmail ?? ""}
            placeholder="you@email.com"
            aria-invalid={state.status === "error" || undefined}
            className="h-9 min-w-0 flex-1 border border-foreground/25 bg-background px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive sm:w-60 sm:flex-none"
          />
          <Button type="submit" disabled={pending} className="h-9 px-4">
            {pending ? "Sending…" : "Email me"}
          </Button>
        </form>
      )}
      {state.status === "error" && (
        <p className="mt-2 text-xs text-destructive sm:mt-0" role="alert">{state.message}</p>
      )}
    </section>
  );
}
