import Link from "next/link";
import type { ReactNode } from "react";
import { MessageSquareText } from "lucide-react";
import { ENTRY_META } from "@/lib/entry-meta";
import { cn } from "@/lib/format";
import type { RecordKind } from "@/lib/types";

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="editorial text-[34px] leading-tight md:text-[42px]">{title}</h1>
        {subtitle && <p className="mt-2 text-[13px] leading-relaxed text-ink-2">{subtitle}</p>}
      </div>
      {action}
    </header>
  );
}

export function Card({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("premium-card rounded-2xl border border-line bg-surface", className)}>
      {children}
    </section>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="text-base md:text-[15px] font-semibold tracking-[-.02em]">{children}</h2>
      {action}
    </div>
  );
}

export function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="text-sm font-medium text-accent hover:underline">
      {children}
    </Link>
  );
}

export function TypeIcon({ type, size = "md" }: { type: RecordKind; size?: "sm" | "md" | "lg" }) {
  const meta = ENTRY_META[type];
  const Icon = meta.icon;
  return (
    <span
      className={cn(
        "grid shrink-0 place-items-center rounded-xl",
        meta.soft,
        meta.text,
        size === "sm" && "size-8 rounded-lg",
        size === "md" && "size-10",
        size === "lg" && "size-12",
      )}
    >
      <Icon className={size === "lg" ? "size-6" : size === "md" ? "size-5" : "size-4"} />
    </span>
  );
}

export function TypeBadge({ type }: { type: RecordKind }) {
  const meta = ENTRY_META[type];
  const Icon = meta.icon;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-0.5 text-xs font-medium text-ink-2">
      <Icon className={cn("size-3.5", meta.text)} />
      {meta.label}
    </span>
  );
}

export function Chips({
  items,
}: {
  items: { href: string; label: ReactNode; active: boolean }[];
}) {
  return (
    <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:px-0">
      {items.map((it) => (
        <Link
          key={it.href}
          href={it.href}
          scroll={false}
          className={cn(
            "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border px-3.5 py-2 text-[13px] transition-colors",
            it.active
              ? "border-accent/10 bg-accent-soft font-medium text-accent"
              : "border-line bg-surface text-ink-2 hover:text-ink",
          )}
        >
          {it.label}
        </Link>
      ))}
    </div>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line px-6 py-12 text-center text-[15px] text-muted">
      {children}
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 text-[15px] text-ink">{children === "" || children == null ? "—" : children}</dd>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-2xl bg-surface-2", className)} />;
}

export function PageSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-24" />
      <Skeleton className="h-40" />
      <Skeleton className="h-64" />
    </div>
  );
}

export function ButtonLink({
  href,
  children,
  variant = "primary",
  className,
}: {
  href: string;
  children: ReactNode;
  variant?: "primary" | "secondary";
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-lg px-4 text-[13px] font-medium transition-colors",
        variant === "primary"
          ? "bg-accent text-accent-ink hover:opacity-90"
          : "border border-line bg-surface text-ink hover:bg-surface-2",
        className,
      )}
    >
      {children}
    </Link>
  );
}

// The message dad typed in Telegram, as he wrote it.
export function RawMessage({ text }: { text: string }) {
  return (
    <Card className="p-4">
      <p className="flex items-center gap-2 text-xs uppercase tracking-wide text-muted">
        <MessageSquareText className="size-4" /> Original Telegram message
      </p>
      <p className="mt-2 inline-block whitespace-pre-line rounded-2xl rounded-tl-sm bg-surface-2 px-3.5 py-2 text-[15px]">{text}</p>
    </Card>
  );
}
