import type { Metadata } from "next";
import { Archivo, Instrument_Sans } from "next/font/google";
import "./globals.css";
import { PostHogProvider } from "@/components/posthog-provider";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";

// Archivo, stretched wide on its width axis, is the display voice:
// headlines, the wordmark, big figures.
const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
  axes: ["wdth"],
});

// Instrument Sans carries the interface and body copy.
const instrument = Instrument_Sans({
  variable: "--font-instrument",
  subsets: ["latin"],
});

const SITE_JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": "https://crushco.app/#organization",
      name: "Crush",
      url: "https://crushco.app",
    },
    {
      "@type": "WebSite",
      "@id": "https://crushco.app/#website",
      name: "Crush",
      url: "https://crushco.app",
      publisher: { "@id": "https://crushco.app/#organization" },
    },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL("https://crushco.app"),
  title: "Crush — The companies you'd actually leave for",
  description:
    "Tell Crush which companies you'd actually leave for. We watch their job boards every morning and email you the day your exact role opens. One email, nothing else.",
  keywords: ["startup jobs", "tech job alerts", "dream company hiring", "job tracker", "startup hiring", "tech jobs", "job alerts"],
  openGraph: {
    title: "Crush — The companies you'd actually leave for",
    description: "Name the companies you'd actually leave for. We watch their job boards and email you the day your exact role opens. One email, nothing else.",
    url: "https://crushco.app",
    siteName: "Crush",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Crush — The companies you'd actually leave for",
    description: "Name the companies you'd actually leave for. We watch their job boards and email you the day your exact role opens. One email, nothing else.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${archivo.variable} ${instrument.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(SITE_JSON_LD) }}
        />
        <ThemeProvider>
          <PostHogProvider>
            {children}
          </PostHogProvider>
          <Toaster position="bottom-center" />
        </ThemeProvider>
      </body>
    </html>
  );
}
