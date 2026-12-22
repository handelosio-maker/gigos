import { fillOperator, operator } from "@/lib/service/legal";
import { parseLegal } from "@/lib/service/legal-text";

/** Renders one legal text with the operator's details filled in from the environment. */
export function LegalPage({ eyebrow, title, text }: { eyebrow: string; title: string; text: string }) {
  const blocks = parseLegal(fillOperator(text, operator()));
  return (
    <article className="space-y-4">
      <header>
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-3">{eyebrow}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
      </header>
      {blocks.map((b, i) => {
        if (b.kind === "h2")
          return (
            <h2 key={i} className="pt-2 text-[15px] font-semibold text-foreground">
              {b.text}
            </h2>
          );
        if (b.kind === "ul")
          return (
            <ul key={i} className="list-disc space-y-1 pl-5 text-[13.5px] text-ink-2">
              {b.items.map((item, j) => (
                <li key={j}>{item}</li>
              ))}
            </ul>
          );
        return (
          <p key={i} className="text-[13.5px] leading-relaxed text-ink-2">
            {b.text}
          </p>
        );
      })}
    </article>
  );
}
