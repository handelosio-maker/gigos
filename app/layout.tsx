import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { AppShell } from "@/components/app-shell";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { FitCutoffsProvider } from "@/lib/fit-context";
import { readProfileSafe } from "@/lib/profile";
import { getNavCounts } from "@/lib/queries";

// Local-first tool over a live SQLite file — always render against current data.
export const dynamic = "force-dynamic";

const geistSans = Geist({
  variable: "--font-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "GigOS · Proposal bot for freelancers",
  description:
    "Run your freelance pipeline: gig board, action queue, proposal studio, and win-rate analytics.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const counts = await getNavCounts();
  // The user's band cut-offs, read once per request; every chip, filter and board follows them.
  const { profile, error: profileError } = readProfileSafe();
  if (profileError) console.error(`[gigos] ${profileError} — using the default cut-offs; open /setup to replace the file.`);

  return (
    <html
      lang="en"
      className={`dark ${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-dvh">
        <TooltipProvider>
          <FitCutoffsProvider cutoffs={profile.fit.cutoffs}>
            <AppShell counts={counts}>{children}</AppShell>
          </FitCutoffsProvider>
        </TooltipProvider>
        <Toaster position="bottom-right" />
      </body>
    </html>
  );
}
