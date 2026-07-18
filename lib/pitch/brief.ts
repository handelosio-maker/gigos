import { clampText, htmlToText } from "./text";

/** Fetch the live posting and reduce it to plain brief text (clamped ~12k chars). */

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const MAX_BRIEF_CHARS = 12_000;

export async function fetchBrief(url: string): Promise<string> {
  // Stored/user-entered URLs are fetched server-side — never follow non-web schemes.
  const protocol = new URL(url).protocol;
  if (protocol !== "http:" && protocol !== "https:")
    throw new Error(`Brief fetch refused: ${protocol} URL`);
  const res = await fetch(url, {
    headers: { "user-agent": UA, accept: "text/html" },
    redirect: "follow",
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Brief fetch failed: HTTP ${res.status}`);
  const text = htmlToText(await res.text());
  if (text.length < 200) throw new Error("Brief page had no usable text");
  return clampText(text, MAX_BRIEF_CHARS);
}
