import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { ServiceDocument } from "@/components/service-document";
import { isService } from "@/lib/role";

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
  // Under the service role the document is bare: the dynamic import keeps the
  // database and the profile out of the module graph entirely (Vercel's
  // filesystem is read-only and has neither).
  let body: React.ReactNode;
  if (isService()) {
    body = <ServiceDocument>{children}</ServiceDocument>;
  } else {
    const { AppDocument } = await import("@/components/app-document");
    body = <AppDocument>{children}</AppDocument>;
  }

  return (
    <html
      lang="en"
      className={`dark ${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-dvh">{body}</body>
    </html>
  );
}
