import Link from "next/link";
import type { Metadata } from "next";
import { Suspense } from "react";
import { CircleAlert, RefreshCcw, ShieldCheck } from "lucide-react";
import { HorizontalBars, StackedColumns } from "@/components/charts";
import { LineChart, type LinePoint } from "@/components/line-chart";
import { Card, PageHeader, PageSkeleton, SectionTitle } from "@/components/ui";
import { getActivities, getDripLitresByDay, getMonthlyUsage, getProblems, getProducts, getReadingSeries, getReadings, getSprayRotation, getToday, type ReadingPoint } from "@/lib/data";
import { addMonths, dayKey, formatMonthShort, formatShort, monthKey } from "@/lib/dates";
import { cn } from "@/lib/format";

export const metadata: Metadata = { title: "Reports" };

const TREND_DAYS = 90;

export default function ReportsPage() {
  return (
    <>
      <PageHeader title="Reports" subtitle="Drip and polybag readings, Baja AB used, and spraying" />
      <Suspense fallback={<PageSkeleton />}>
        <Reports />
      </Suspense>
    </>
  );
}

const pointsOf = (series: ReadingPoint[], key: "ec" | "ph"): LinePoint[] =>
  series.flatMap((s) => (s[key] !== undefined ? [{ date: s.date, value: s[key]!, href: `/readings/${s.id}` }] : []));

const avg = (values: number[]) => (values.length ? (values.reduce((s, v) => s + v, 0) / values.length).toFixed(1) : "—");

async function Reports() {
  const today = await getToday();
  const months = Array.from({ length: 6 }, (_, i) => addMonths(monthKey(today), i - 5));
  const [drip, polybag, litres, usage, rotation, problems, sprays90, products, drip30, polybag30] = await Promise.all([
    getReadingSeries("drip", TREND_DAYS),
    getReadingSeries("polybag", TREND_DAYS),
    getDripLitresByDay(14),
    getMonthlyUsage(months),
    getSprayRotation(),
    getProblems(),
    getActivities({ type: "spray", sinceDays: 90 }),
    getProducts(),
    getReadings({ kind: "drip", sinceDays: 30 }),
    getReadings({ kind: "polybag", sinceDays: 30 }),
  ]);

  const events = problems.map((p) => ({ date: p.foundOn, label: p.title, href: `/problems/${p.id}` }));
  const morning = polybag.filter((p) => p.period !== "evening");
  const evening = polybag.filter((p) => p.period === "evening");

  const uses = new Map<string, number>();
  for (const a of sprays90) if (a.type === "spray") for (const x of a.spray.items) uses.set(x.productId, (uses.get(x.productId) ?? 0) + 1);
  const topSprays = [...uses]
    .sort((a, z) => z[1] - a[1])
    .slice(0, 8)
    .map(([id, n]) => {
      const p = products.find((x) => x.id === id);
      return { label: p?.name ?? "Unknown", value: n, seriesKey: p?.category === "foliar" ? "foliar" : "racun" };
    });

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Average drip EC, 30 days" value={avg(drip30.flatMap((r) => (r.ec !== undefined ? [r.ec] : [])))} note="mS/cm" />
        <Stat label="Average polybag EC, 30 days" value={avg(polybag30.flatMap((r) => (r.ec !== undefined ? [r.ec] : [])))} note="mS/cm" />
        <Stat label="Drip water, 30 days" value={`${Math.round(drip30.reduce((s, r) => s + (r.litres ?? 0), 0)).toLocaleString("en-MY")} L`} />
        <Stat label="Sprays, 90 days" value={String(sprays90.length)} />
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <LineChart title="Drip EC" subtitle={`Water to the plants, last ${TREND_DAYS} days`} unit="mS/cm" color="var(--water)" points={pointsOf(drip, "ec")} events={events} />
        <LineChart title="Drip pH" subtitle={`Water to the plants, last ${TREND_DAYS} days`} color="var(--water)" points={pointsOf(drip, "ph")} events={events} />
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <LineChart title="Polybag EC · morning" subtitle={`Pagi, last ${TREND_DAYS} days`} unit="mS/cm" color="var(--good)" points={pointsOf(morning, "ec")} events={events} />
        <LineChart title="Polybag EC · evening" subtitle={`Petang, last ${TREND_DAYS} days`} unit="mS/cm" color="var(--baja)" points={pointsOf(evening, "ec")} events={events} />
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <LineChart title="Polybag pH · morning" subtitle={`Pagi, last ${TREND_DAYS} days`} color="var(--good)" points={pointsOf(morning, "ph")} events={events} />
        <LineChart title="Polybag pH · evening" subtitle={`Petang, last ${TREND_DAYS} days`} color="var(--baja)" points={pointsOf(evening, "ph")} events={events} />
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <StackedColumns
          title="Drip water per day"
          subtitle="Litres, last 14 days"
          series={[{ key: "litres", label: "Litres", color: "var(--water)" }]}
          unit="L"
          data={litres.map((d) => ({ label: formatShort(d.day), values: { litres: d.litres } }))}
        />
        <StackedColumns
          title="Baja AB used per month"
          subtitle="kg of A and B mixed into stock"
          series={[
            { key: "a", label: "A", color: "var(--baja)" },
            { key: "b", label: "B", color: "var(--water)" },
          ]}
          unit="kg"
          data={usage.map((u) => ({ label: formatMonthShort(u.month), values: { a: u.aKg, b: u.bKg } }))}
        />
      </div>

      <HorizontalBars
        title="Most used in sprays"
        subtitle="Times in a Racun + Foliar mix, last 90 days"
        series={[
          { key: "racun", label: "Racun", color: "var(--spray)" },
          { key: "foliar", label: "Foliar", color: "var(--good)" },
        ]}
        valueLabel="Times"
        unit="×"
        data={topSprays}
      />

      <Card className="p-5 md:p-6">
        <SectionTitle>
          <span className="flex items-center gap-2">
            <RefreshCcw className="size-4 text-muted" /> Racun rotation
          </span>
        </SectionTitle>
        {rotation.recent.length === 0 ? (
          <p className="text-[15px] text-muted">No racun sprayed yet.</p>
        ) : rotation.warnings.length > 0 ? (
          <div className="mb-4 space-y-2">
            {rotation.warnings.map((w) => (
              <p key={w.ingredient} className="flex items-start gap-2 rounded-xl bg-warn-soft px-3.5 py-3 text-[15px] text-warn-ink">
                <CircleAlert className="mt-0.5 size-5 shrink-0" />
                <span>
                  <b className="font-medium">{w.ingredient}</b> was in {w.n} of the last 5 sprays. Rotate to a different racun so pests don&apos;t build resistance.
                </span>
              </p>
            ))}
          </div>
        ) : (
          <p className="mb-4 flex items-center gap-2 rounded-xl bg-good-soft px-3.5 py-3 text-[15px] text-good-ink">
            <ShieldCheck className="size-5 shrink-0" /> Good rotation. No racun used 3 times in the last 5 sprays.
          </p>
        )}
        {rotation.recent.length > 0 && <p className="mb-2 text-sm text-ink-2">Racun in the last sprays, newest first</p>}
        <ol className="flex flex-wrap gap-2">
          {rotation.recent.map((r, i) => (
            <li key={`${r.activity.id}-${i}`}>
              <Link
                href={`/entries/${r.activity.id}`}
                className={cn(
                  "inline-flex min-h-11 flex-col justify-center rounded-lg border px-3 py-1.5 text-[13px] leading-tight hover:bg-surface-2",
                  rotation.warnings.some((w) => w.ingredient === r.ingredient) ? "border-warn/60" : "border-line",
                )}
              >
                <span className="font-medium">{r.ingredient}</span>
                <span className="text-xs text-muted">{formatShort(dayKey(r.activity.occurredAt))}</span>
              </Link>
            </li>
          ))}
        </ol>
      </Card>
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <Card className="p-4">
      <p className="text-sm text-ink-2">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight">{value}</p>
      {note && <p className="mt-0.5 text-sm text-muted">{note}</p>}
    </Card>
  );
}
