import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { scoutGigs } from "@/lib/db/schema";
import { fetchBrief } from "@/lib/pitch/brief";

/**
 * POST /api/scout-brief/[id] — fetch the scout job's posting, reduce it to plain
 * text (lib/pitch/brief), and cache it on the row (brief_text / brief_fetched_at).
 * Pure fetch + regex — runs everywhere, including Vercel (NOT behind
 * SYNC_DISABLED). Returns the cached text without refetching when present.
 */
export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const job = await db.select().from(scoutGigs).where(eq(scoutGigs.id, id)).get();
  if (!job) {
    return NextResponse.json(
      { ok: false, error: "That role is no longer in your scout list." },
      { status: 404 },
    );
  }
  if (job.briefText) {
    return NextResponse.json({ ok: true, text: job.briefText, cached: true });
  }
  if (!job.url) {
    return NextResponse.json(
      { ok: false, error: "This role has no posting URL to read from." },
      { status: 422 },
    );
  }
  try {
    const text = await fetchBrief(job.url);
    await db
      .update(scoutGigs)
      .set({ briefText: text, briefFetchedAt: new Date() })
      .where(eq(scoutGigs.id, id))
      .run();
    return NextResponse.json({ ok: true, text, cached: false });
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Couldn't read the posting — it may be behind a login, expired, or blocking robots. Open the posting directly instead.",
      },
      { status: 502 },
    );
  }
}
