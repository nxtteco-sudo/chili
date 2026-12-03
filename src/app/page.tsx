import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, ArrowUpRight, CalendarDays, CircleCheck, CircleDashed, ChevronRight, Leaf, ShieldAlert, ShieldCheck } from "lucide-react";
import { ActivityRow, ProblemRow, PurchaseRow, ReadingRow } from "@/components/activity-row";
import { GardenArt } from "@/components/garden-art";
import { LineChart } from "@/components/line-chart";
import { Card, PageSkeleton, SectionTitle, TextLink, TypeIcon } from "@/components/ui";
import { getActivities, getHarvestSafety, getLastByType, getProblems, getProducts, getPurchases, getReadings, getReadingSeries, getSupplies } from "@/lib/data";
import { addDays, dayKey, diffDays, formatFull, formatWeekday, relativeDay } from "@/lib/dates";
import { describeActivity } from "@/lib/describe";
import { ENTRY_META } from "@/lib/entry-meta";
import { cn, formatQty } from "@/lib/format";
import { friendlyQty } from "@/lib/units";
import type { Product, RecordKind } from "@/lib/types";

export default function HomePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Home />
    </Suspense>
  );
}

const readingText = (r?: { litres?: number; ec?: number; ph?: number }) =>
  r ? [r.litres !== undefined && formatQty(r.litres, "L"), r.ec !== undefined && `EC ${r.ec}`, r.ph !== undefined && `pH ${r.ph}`].filter(Boolean).join(" · ") : "Nothing logged yet";

async function Home() {
  const [products, last, safety, problems, activities, readings, purchases, dripSeries, supplies] = await Promise.all([
    getProducts(),
    getLastByType(),
    getHarvestSafety(),
    getProblems(),
    getActivities({ sinceDays: 6 }),
    getReadings({ sinceDays: 6 }),
    getPurchases({ sinceDays: 6 }),
    getReadingSeries("drip", 30),
    getSupplies(),
  ]);
  const { today } = safety;
  const todays = readings.filter((r) => dayKey(r.occurredAt) === today);
  const jobs = [
    { label: "Daily drip", done: todays.some((r) => r.kind === "drip"), href: "/log/reading?kind=drip" },
    { label: "Polybag morning", done: todays.some((r) => r.kind === "polybag" && r.period === "morning"), href: "/log/reading?kind=polybag" },
    { label: "Polybag evening", done: todays.some((r) => r.kind === "polybag" && r.period === "evening"), href: "/log/reading?kind=polybag" },
  ];

  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const allDates = [...activities.map((a) => a.occurredAt), ...readings.map((r) => r.occurredAt), ...purchases.map((p) => p.occurredAt)].map(dayKey);
  const counts = days.map((day) => allDates.filter((d) => d === day).length);
  const max = Math.max(...counts, 1);

  const recent = [
    ...activities.map((a) => ({ at: a.occurredAt, el: <ActivityRow key={a.id} activity={a} products={products} dateLabel={relativeDay(dayKey(a.occurredAt), today)} /> })),
    ...readings.map((r) => ({ at: r.occurredAt, el: <ReadingRow key={r.id} reading={r} dateLabel={relativeDay(dayKey(r.occurredAt), today)} /> })),
    ...purchases.map((p) => ({ at: p.occurredAt, el: <PurchaseRow key={p.id} purchase={p} products={products} dateLabel={relativeDay(dayKey(p.occurredAt), today)} /> })),
  ]
    .sort((a, z) => z.at.localeCompare(a.at))
    .slice(0, 6);

  const stock = supplies
    .filter((s) => s.stock.purchases > 0)
    .map((s) => ({ ...s, ratio: s.stock.bought > 0 ? (s.stock.ab ? Math.min(s.stock.ab.aLeftKg, s.stock.ab.bLeftKg) / s.stock.ab.boughtKg : s.stock.left / s.stock.bought) : 0 }))
    .sort((a, z) => a.ratio - z.ratio)
    .slice(0, 5);

  return (
    <div className="dashboard-home space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-2 text-[10px] font-medium uppercase tracking-[.2em] text-muted">Your farm, at a glance</p>
          <h1 className="editorial text-[38px] leading-[1.1] sm:text-[46px]">
            <span className="hidden md:inline">A little closer to a better harvest</span>
            <span className="md:hidden">Your farm, today</span>
            <span className="text-[#95a877]">.</span>
          </h1>
          <p className="mt-3 text-[13px] text-ink-2">Supplies, stock AB, drip, polybag, sprays and problems, all in one place.</p>
        </div>
        <span className="flex shrink-0 items-center gap-2 rounded-lg border border-line bg-white px-3 py-2.5 text-[11px] text-ink-2">
          <CalendarDays className="size-3.5" />
          {formatFull(today)}
        </span>
      </header>

      <section className="farm-hero relative isolate flex min-h-[222px] overflow-hidden rounded-[20px] border border-[#e2e8d6] bg-[#eef2e6]">
        <div className="farm-hero-copy relative z-10 flex max-w-[65%] flex-col justify-center px-5 py-7 sm:max-w-[58%] sm:px-8">
          <span className="mb-4 flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-[.16em] text-[#718356]">
            <span className="size-1.5 rounded-full bg-[#83965d]" /> Today&apos;s jobs
          </span>
          <ul className="space-y-2">
            {jobs.map((j) => (
              <li key={j.label}>
                <Link href={j.href} className={cn("flex items-center gap-2 text-[15px]", j.done ? "text-[#354f36]" : "text-[#71806a] hover:text-accent")}>
                  {j.done ? <CircleCheck className="size-5 text-good" /> : <CircleDashed className="size-5" />}
                  {j.label}
                  {!j.done && <span className="text-[11px] text-accent">· log it</span>}
                </Link>
              </li>
            ))}
          </ul>
          <Link href="/log" className="mt-5 inline-flex w-fit items-center gap-3 text-[11px] font-semibold text-accent">
            Add an entry <ArrowRight className="size-3.5" />
          </Link>
        </div>
        <div className="farm-hero-art absolute -right-16 bottom-0 h-[225px] w-[355px] opacity-80 sm:right-2 sm:h-[255px] sm:w-[440px] sm:opacity-100 lg:right-6">
          <GardenArt />
        </div>
      </section>

      <div className="dashboard-metrics grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Tile type="stock_ab" href={last.stock_ab && `/entries/${last.stock_ab.id}`} day={last.stock_ab && dayKey(last.stock_ab.occurredAt)} today={today} sub={last.stock_ab ? describeActivity(last.stock_ab, products).title.replace("Stock AB: ", "") : "Nothing logged yet"} />
        <Tile type="drip" href="/timeline?type=drip" day={last.drip && dayKey(last.drip.occurredAt)} today={today} sub={readingText(last.drip)} />
        <Tile type="polybag" href="/timeline?type=polybag" day={last.polybag && dayKey(last.polybag.occurredAt)} today={today} sub={readingText(last.polybag)} />
        <Tile type="spray" href={last.spray && `/entries/${last.spray.id}`} day={last.spray && dayKey(last.spray.occurredAt)} today={today} sub={last.spray ? describeActivity(last.spray, products).title : "Nothing logged yet"} />
      </div>

      <HarvestNotice safety={safety} products={products} />

      <div className="dashboard-analysis grid grid-cols-1 items-start gap-5 xl:grid-cols-[1.65fr_1fr]">
        <LineChart
          title="Drip EC"
          subtitle="Water going to the plants, last 30 days"
          unit="mS/cm"
          color="var(--water)"
          points={dripSeries.flatMap((s) => (s.ec !== undefined ? [{ date: s.date, value: s.ec, href: `/readings/${s.id}` }] : []))}
          events={problems.map((p) => ({ date: p.foundOn, label: p.title, href: `/problems/${p.id}` }))}
        />
        <Card className="flex flex-col p-5 md:p-6">
          <SectionTitle
            action={
              <Link href="/timeline?range=7" aria-label="View this week" className="text-muted hover:text-accent">
                <ArrowUpRight className="size-4" />
              </Link>
            }
          >
            A week on the farm
          </SectionTitle>
          <p className="text-xs text-muted">Every record, every day.</p>
          <div className="mb-5 mt-5 flex items-baseline gap-2">
            <span className="text-[36px] font-medium leading-none tracking-[-.07em]">{allDates.length}</span>
            <span className="text-xs text-muted">records this week</span>
          </div>
          <div className="flex min-h-[133px] flex-1 items-end gap-2.5 border-b border-line pb-0 sm:gap-4">
            {days.map((day, i) => (
              <div key={day} aria-label={`${formatWeekday(day)}: ${counts[i]} records`} className="flex h-[133px] flex-1 items-end justify-center rounded-t-lg bg-[#f5f6f0] pt-5">
                <span
                  className={cn("relative block w-full rounded-t-md", day === today ? "bg-[#526f43]" : "bg-[#d8e1c9]")}
                  style={{ height: `${counts[i] ? Math.max(12, (counts[i] / max) * 100) : 0}%` }}
                >
                  <span className="absolute -top-5 left-1/2 -translate-x-1/2 text-[9px] text-muted">{counts[i]}</span>
                </span>
              </div>
            ))}
          </div>
          <div className="mt-2 flex gap-2.5 sm:gap-4">
            {days.map((day) => (
              <span key={day} className={cn("flex-1 text-center text-[9px]", day === today ? "font-semibold text-accent" : "text-muted")}>
                {new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`))}
              </span>
            ))}
          </div>
          <div className="mt-5 flex items-center justify-between border-t border-line pt-4 text-[10px]">
            <span className="text-muted">A good habit grows over time.</span>
            <Leaf className="size-3.5 text-[#8da475]" />
          </div>
        </Card>
      </div>

      <div className="dashboard-recent grid grid-cols-1 items-start gap-5 xl:grid-cols-[1.65fr_1fr]">
        <Card>
          <div className="px-5 pb-1 pt-5 md:px-6">
            <SectionTitle action={<TextLink href="/timeline">View timeline <ArrowRight className="ml-1 inline size-3" /></TextLink>}>Recent records</SectionTitle>
            <p className="mb-4 text-[11px] text-muted">The latest from the farm and the Telegram bot.</p>
          </div>
          <div className="divide-y divide-line border-t border-line">
            {recent.length ? recent.map((r) => r.el) : <p className="p-6 text-sm text-muted">Nothing this week yet. <Link href="/log" className="text-accent underline">Add an entry.</Link></p>}
          </div>
        </Card>
        <div className="space-y-5">
          <Card className="p-5 md:p-6">
            <SectionTitle action={<TextLink href="/supplies">All supplies</TextLink>}>Stock</SectionTitle>
            {stock.length === 0 ? (
              <p className="text-sm text-muted">No purchases logged yet.</p>
            ) : (
              <ul className="divide-y divide-line">
                {stock.map(({ product: p, stock: s }) => (
                  <li key={p.id}>
                    <Link href={`/supplies/${p.id}`} className="flex items-center justify-between gap-3 py-2.5 text-[13px] hover:text-accent">
                      <span className="truncate">{p.name}</span>
                      <span className={cn("tabular shrink-0", (s.ab ? Math.min(s.ab.aLeftKg, s.ab.bLeftKg) : s.left) <= 0 ? "font-medium text-warn-ink" : "text-ink-2")}>
                        {s.ab ? `A ${formatQty(s.ab.aLeftKg, "kg")} · B ${formatQty(s.ab.bLeftKg, "kg")}` : `${friendlyQty(s.left, p.unit)} left`}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card>
            <div className="px-5 pt-5 md:px-6">
              <SectionTitle action={<TextLink href="/problems">All problems</TextLink>}>Problems</SectionTitle>
            </div>
            {problems.length === 0 ? (
              <p className="px-5 pb-5 text-sm text-muted md:px-6">No problems logged. 🌱</p>
            ) : (
              <div className="divide-y divide-line border-t border-line">
                {problems.slice(0, 3).map((p) => (
                  <ProblemRow key={p.id} problem={p} dateLabel={relativeDay(p.foundOn, today)} />
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

function Tile({ type, href, day, today, sub }: { type: RecordKind; href?: string; day?: string; today: string; sub: string }) {
  const inner = (
    <>
      <div className="flex items-center justify-between">
        <span className="text-[11px] text-ink-2">Last {ENTRY_META[type].label}</span>
        <TypeIcon type={type} size="sm" />
      </div>
      <p className="mt-3 text-[27px] font-medium leading-none tracking-[-.05em]">{day ? relativeDay(day, today) : "No entries"}</p>
      <p className="mt-3 truncate text-[10px] text-muted">{sub}</p>
    </>
  );
  const cls = "metric-card rounded-2xl border border-line bg-white p-5";
  return href ? (
    <Link href={href} className={cls}>
      {inner}
    </Link>
  ) : (
    <div className={cls}>{inner}</div>
  );
}

function HarvestNotice({ safety: { blocking, today }, products }: { safety: Awaited<ReturnType<typeof getHarvestSafety>>; products: Product[] }) {
  const names = blocking?.spray.items.map((x) => products.find((p) => p.id === x.productId)).filter((p) => p?.category === "racun" && p.phiDays).map((p) => p!.name);
  const Icon = blocking ? ShieldAlert : ShieldCheck;
  const content = (
    <>
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-white/75">
        <Icon className="size-[18px]" strokeWidth={1.5} />
      </span>
      <div className="flex-1">
        <p className="text-xs font-medium">{blocking ? `Let the harvest wait until ${formatWeekday(blocking.spray.safeHarvestOn)}` : "Ready when you are. Safe to harvest."}</p>
        <p className="mt-1 text-[10px] leading-relaxed opacity-80">
          {blocking
            ? `${names?.join(", ") || "Racun"} waiting period · ${diffDays(blocking.spray.safeHarvestOn, today)} days remaining. Jangan tuai lagi.`
            : "No recorded racun waiting period is running. Selamat tuai."}
        </p>
      </div>
      {blocking && <ChevronRight className="size-4 shrink-0" />}
    </>
  );
  const cls = cn("harvest-notice flex items-center gap-3 rounded-xl border px-4 py-3", blocking ? "border-[#eddfc2] bg-[#fcf8ed] text-warn-ink" : "border-[#dce7cf] bg-good-soft text-good-ink");
  return blocking ? (
    <Link href={`/entries/${blocking.id}`} className={cls}>
      {content}
    </Link>
  ) : (
    <div className={cls}>{content}</div>
  );
}
