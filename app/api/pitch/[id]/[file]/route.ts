import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { pitchDir } from "@/lib/pitch/generate";

/** GET /api/pitch/[id]/[file] — serve a generated proposal document (Mac-local files). */

const ALLOWED: Record<string, string> = {
  "proposal.pdf": "application/pdf",
  "proposal.html": "text/html; charset=utf-8",
};

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string; file: string }> },
) {
  const { id, file } = await params;
  const contentType = ALLOWED[file];
  // allowlist + id shape check ⇒ no path traversal
  if (!contentType || !/^[a-zA-Z0-9-]+$/.test(id)) {
    return NextResponse.json({ ok: false, error: "Unknown proposal file." }, { status: 404 });
  }
  try {
    const buf = await readFile(path.join(pitchDir(id), file));
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "content-type": contentType,
        "content-disposition": `inline; filename="${file}"`,
        "cache-control": "no-store",
      },
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Proposal file not found — generate the proposal first (from the Mac)." },
      { status: 404 },
    );
  }
}
