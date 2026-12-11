import {
  BellRing,
  Mail,
  MailOpen,
  MailPlus,
  RefreshCw,
  StickyNote,
  Video,
} from "lucide-react";

const MAP: Record<string, { icon: typeof Mail; color: string }> = {
  status_change: { icon: RefreshCw, color: "#B8962A" },
  note: { icon: StickyNote, color: "#6B7686" },
  email_in: { icon: MailOpen, color: "#2E9E6A" },
  email_out: { icon: Mail, color: "#3A5BD9" },
  interview: { icon: Video, color: "#2E9E6A" },
  follow_up: { icon: MailPlus, color: "#B8962A" },
  reminder: { icon: BellRing, color: "#B8962A" },
};

export function ActivityIcon({ type, size = "md" }: { type: string; size?: "sm" | "md" }) {
  const meta = MAP[type] ?? MAP.note;
  const Icon = meta.icon;
  const box = size === "sm" ? "size-6" : "size-7";
  const glyph = size === "sm" ? "size-3" : "size-3.5";
  return (
    <span
      className={`grid ${box} shrink-0 place-items-center rounded-lg`}
      style={{ background: `color-mix(in oklab, ${meta.color} 13%, transparent)` }}
    >
      <Icon className={glyph} style={{ color: meta.color }} />
    </span>
  );
}
