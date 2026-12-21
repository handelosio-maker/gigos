/**
 * The freelancing lanes a GigOS user can pick in setup. Data only, no UI:
 * the terminal door, the Setup page and the market fetch all read this list.
 *
 * `query` is the primary Freelancer.com directory query for the lane;
 * `secondary` deepens the pool when fewer than 10 earners qualify.
 */

export interface LaneDef {
  id: string;
  label: string;
  query: string;
  secondary: string[];
}

export const LANES: LaneDef[] = [
  { id: "web-dev", label: "Web development", query: "web development", secondary: ["javascript"] },
  { id: "shopify", label: "Shopify / e-commerce", query: "shopify", secondary: ["ecommerce"] },
  { id: "wordpress", label: "WordPress", query: "wordpress", secondary: [] },
  { id: "mobile", label: "Mobile apps", query: "mobile app development", secondary: ["flutter"] },
  { id: "ai-automation", label: "AI & automation", query: "ai", secondary: ["automation"] },
  { id: "data", label: "Data & analytics", query: "data analysis", secondary: ["python"] },
  { id: "design", label: "Design & branding", query: "graphic design", secondary: ["logo design"] },
  { id: "ui-ux", label: "UI/UX", query: "ui/ux design", secondary: ["figma"] },
  { id: "copywriting", label: "Copywriting & content", query: "copywriting", secondary: ["content writing"] },
  { id: "video", label: "Video & animation", query: "video editing", secondary: ["animation"] },
  { id: "marketing", label: "Marketing & SEO", query: "digital marketing", secondary: ["seo"] },
  { id: "translation", label: "Translation", query: "translation", secondary: [] },
];

const OTHER_PREFIX = "other:";

export function laneDef(id: string): LaneDef | undefined {
  return LANES.find((l) => l.id === id);
}

function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** A lane the user typed themself. Label stays as typed; the query is what the directory is asked. */
export function otherLane(query: string): LaneDef {
  const label = query.trim();
  const q = label.toLowerCase();
  return { id: `${OTHER_PREFIX}${slug(q)}`, label, query: q, secondary: [] };
}

/** `laneDef(id)` for a curated id; `otherLane(text)` for `other:<text>`. */
export function resolveLane(idOrOther: string): LaneDef | undefined {
  if (idOrOther.startsWith(OTHER_PREFIX)) {
    const text = idOrOther.slice(OTHER_PREFIX.length);
    return text.trim() ? otherLane(text) : undefined;
  }
  return laneDef(idOrOther);
}
