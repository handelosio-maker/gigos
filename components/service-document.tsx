import Link from "next/link";
import { PLAN_NAME } from "@/lib/pro";

/**
 * The service deployment's document body: no shell, no database, no profile.
 * A small header and footer around the unlock and legal pages.
 */
export function ServiceDocument({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-[760px] flex-col px-5 py-8">
      <header className="mb-8 flex items-center gap-3">
        <span className="grid size-8 place-items-center rounded-lg bg-foreground text-[13px] font-bold text-background">G</span>
        <Link href="/unlock" className="text-[15px] font-semibold tracking-tight">
          GigOS
        </Link>
        <span className="rounded-full border border-primary/50 bg-primary/10 px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink-2">
          {PLAN_NAME}
        </span>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="mt-12 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-3">
        <Link href="/legal/impressum" className="hover:text-foreground">
          Impressum
        </Link>
        <Link href="/legal/privacy" className="hover:text-foreground">
          Privacy
        </Link>
        <Link href="/legal/terms" className="hover:text-foreground">
          Terms
        </Link>
        <span>· The app itself runs on your machine and sends nothing here but your key.</span>
      </footer>
    </div>
  );
}
