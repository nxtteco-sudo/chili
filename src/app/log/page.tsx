import Link from "next/link";
import type { Metadata } from "next";
import { ChevronRight } from "lucide-react";
import { PageHeader, TypeIcon } from "@/components/ui";
import { ENTRY_META } from "@/lib/entry-meta";
import type { RecordKind } from "@/lib/types";

export const metadata: Metadata = { title: "Add entry" };

// Same two groups as the Telegram bot: Main Supplies, then the 5 Records.
const RECORDS: { type: RecordKind; href: string; note: string }[] = [
  { type: "stock_ab", href: "/log/new?type=stock_ab", note: "A and B each mixed in a 140 L tank, + any Baja Tambahan in A or B" },
  { type: "drip", href: "/log/reading?kind=drip", note: "Litres, time, EC and pH of the water to the plants" },
  { type: "polybag", href: "/log/reading?kind=polybag", note: "EC and pH at the polybag, morning or evening" },
  { type: "spray", href: "/log/new?type=spray", note: "Racun and foliar mixed with water and sprayed" },
  { type: "problem", href: "/problems/new", note: "A photo, what's wrong, and the solution" },
];

export default function LogPage() {
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title="Add entry" subtitle="What do you want to log?" />
      <p className="mb-3 text-sm font-medium text-ink-2">Main Supplies</p>
      <Choice type="supply" href="/supplies/buy" note="Racun, foliar, Baja Tambahan or Baja AB that was bought" />
      <p className="mb-3 mt-8 text-sm font-medium text-ink-2">Records</p>
      <ul className="space-y-3">
        {RECORDS.map((r) => (
          <li key={r.type}>
            <Choice {...r} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Choice({ type, href, note }: { type: RecordKind; href: string; note: string }) {
  const meta = ENTRY_META[type];
  return (
    <Link href={href} className="flex items-center gap-4 rounded-2xl border border-line bg-surface p-4 transition-colors hover:bg-surface-2">
      <TypeIcon type={type} size="lg" />
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-semibold">
          {meta.label}
          <span className="font-normal text-muted"> · {meta.malay}</span>
        </span>
        <span className="block text-[15px] text-ink-2">{note}</span>
      </span>
      <ChevronRight className="size-5 text-muted" />
    </Link>
  );
}
