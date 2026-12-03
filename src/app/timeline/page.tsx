import type { Metadata } from "next";
import { Suspense } from "react";
import { ActivityRow, PhotoLogRow, ProblemRow, PurchaseRow, ReadingRow } from "@/components/activity-row";
import { SearchForm } from "@/components/search-form";
import { Card, Chips, EmptyState, PageHeader, PageSkeleton } from "@/components/ui";
import { getActivities, getPhotoLogs, getProblems, getProducts, getPurchases, getReadings, getToday } from "@/lib/data";
import { addDays, dayKey, formatWeekday, relativeDay } from "@/lib/dates";
import { ENTRY_META } from "@/lib/entry-meta";
import { href, oneOf, param } from "@/lib/params";
import type { Activity, PhotoLog, Problem, Purchase, Reading, RecordKind } from "@/lib/types";

export const metadata: Metadata = { title: "Timeline" };

const TYPES: RecordKind[] = ["supply", "stock_ab", "drip", "polybag", "spray", "problem"];
const RANGES = { "7": 7, "30": 30, "90": 90, all: undefined } as const;
type RangeKey = keyof typeof RANGES;

export default function TimelinePage(props: PageProps<"/timeline">) {
  return (
    <>
      <PageHeader title="Timeline" subtitle="Everything logged, newest first" />
      <Suspense fallback={<PageSkeleton />}>
        <Timeline searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

type Row =
  | { kind: "activity"; at: string; activity: Activity }
  | { kind: "reading"; at: string; reading: Reading }
  | { kind: "purchase"; at: string; purchase: Purchase }
  | { kind: "problem"; at: string; problem: Problem }
  | { kind: "photo"; at: string; photo: PhotoLog };

async function Timeline({ searchParams }: { searchParams: PageProps<"/timeline">["searchParams"] }) {
  const sp = await searchParams;
  const type = oneOf(param(sp, "type"), TYPES);
  const range: RangeKey = oneOf(param(sp, "range"), ["7", "30", "90", "all"] as const) ?? "30";
  const q = param(sp, "q");
  const sinceDays = RANGES[range];
  const show = (t: RecordKind) => !type || type === t;

  const [today, products, activities, readings, purchases, problems, photos] = await Promise.all([
    getToday(),
    getProducts(),
    show("spray") || show("stock_ab") ? getActivities({ type: type === "spray" || type === "stock_ab" ? type : undefined, q, sinceDays }) : [],
    show("drip") || show("polybag") ? getReadings({ kind: type === "drip" || type === "polybag" ? type : undefined, q, sinceDays }) : [],
    show("supply") ? getPurchases({ q, sinceDays }) : [],
    show("problem") ? getProblems({ q }) : [],
    !type || type === "problem" ? getPhotoLogs({ sinceDays, q }) : [],
  ]);

  const since = sinceDays !== undefined ? addDays(today, -sinceDays) : undefined;
  const rows: Row[] = [
    ...activities.map((a) => ({ kind: "activity" as const, at: a.occurredAt, activity: a })),
    ...readings.map((r) => ({ kind: "reading" as const, at: r.occurredAt, reading: r })),
    ...purchases.map((p) => ({ kind: "purchase" as const, at: p.occurredAt, purchase: p })),
    ...problems.filter((p) => !since || p.foundOn >= since).map((p) => ({ kind: "problem" as const, at: `${p.foundOn}T23:59:00+08:00`, problem: p })),
    ...photos.map((p) => ({ kind: "photo" as const, at: p.occurredAt, photo: p })),
  ].sort((a, z) => z.at.localeCompare(a.at));

  const days = new Map<string, Row[]>();
  for (const r of rows) {
    const key = r.kind === "problem" ? r.problem.foundOn : dayKey(r.at);
    days.set(key, [...(days.get(key) ?? []), r]);
  }
  const base = { type, range: range === "30" ? undefined : range, q };

  return (
    <div className="space-y-4">
      <SearchForm action="/timeline" q={q} placeholder="Search product, pest, notes…" keep={{ type, range: base.range }} />
      <Chips
        items={[
          { href: href("/timeline", { ...base, type: undefined }), label: "All", active: !type },
          ...TYPES.map((t) => {
            const meta = ENTRY_META[t];
            const Icon = meta.icon;
            return {
              href: href("/timeline", { ...base, type: t }),
              label: (
                <>
                  <Icon className={`size-4 ${type === t ? "" : meta.text}`} />
                  {meta.label}
                </>
              ),
              active: type === t,
            };
          }),
        ]}
      />
      <Chips
        items={(["7", "30", "90", "all"] as const).map((r) => ({
          href: href("/timeline", { ...base, range: r === "30" ? undefined : r }),
          label: r === "all" ? "All time" : `Last ${r} days`,
          active: range === r,
        }))}
      />

      {rows.length === 0 ? (
        <EmptyState>Nothing found{q ? ` for “${q}”` : ""}. Try a different filter.</EmptyState>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-muted">{rows.length} entries</p>
          {[...days].map(([key, dayRows]) => (
            <Card key={key}>
              <h2 className="flex items-baseline justify-between border-b border-line px-4 py-2.5">
                <span className="text-[15px] font-semibold">{formatWeekday(key)}</span>
                <span className="text-sm text-muted">{relativeDay(key, today)}</span>
              </h2>
              <div className="divide-y divide-line">
                {dayRows.map((r) =>
                  r.kind === "activity" ? (
                    <ActivityRow key={r.activity.id} activity={r.activity} products={products} />
                  ) : r.kind === "reading" ? (
                    <ReadingRow key={r.reading.id} reading={r.reading} />
                  ) : r.kind === "purchase" ? (
                    <PurchaseRow key={r.purchase.id} purchase={r.purchase} products={products} dateLabel="" />
                  ) : r.kind === "photo" ? (
                    <PhotoLogRow key={r.photo.id} photo={r.photo} />
                  ) : (
                    <ProblemRow key={r.problem.id} problem={r.problem} />
                  ),
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
