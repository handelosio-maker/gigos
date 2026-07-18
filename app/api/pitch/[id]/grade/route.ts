import { NextResponse } from "next/server";
import { gradeProposal } from "@/lib/pitch/grade";

/** POST /api/pitch/[id]/grade — (re)grade an existing proposal vs the live brief. Mac-only. */
export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (process.env.SYNC_DISABLED === "1") {
    return NextResponse.json(
      { ok: false, error: "Grade proposals from the Mac — this deployment has no Claude CLI." },
      { status: 501 },
    );
  }
  const { id } = await params;
  try {
    const grade = await gradeProposal(id);
    return NextResponse.json({ ok: true, grade });
  } catch (err) {
    const message = err instanceof Error ? err.message : "grading failed";
    const status = message.includes("not found")
      ? 404
      : message.startsWith("No generated proposal")
        ? 422
        : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
