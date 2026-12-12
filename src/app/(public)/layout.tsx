import { AdaptiveNav } from "@/components/adaptive-nav";

/**
 * Pages served from cache (company pages): nothing here may read the
 * request, so the header works out who's signed in in the browser.
 */
export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      <AdaptiveNav />
      <main className="mx-auto max-w-[1440px] px-4 py-8 sm:px-7 sm:py-10">{children}</main>
    </div>
  );
}
