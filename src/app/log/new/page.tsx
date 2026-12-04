import type { Metadata } from "next";
import { Suspense } from "react";
import { ActivityForm } from "@/components/activity-form";
import { PageHeader, PageSkeleton } from "@/components/ui";
import { getActivities, getProducts, getToday } from "@/lib/data";
import { nowTime } from "@/lib/dates";
import { ENTRY_META } from "@/lib/entry-meta";
import { oneOf, param } from "@/lib/params";

export const metadata: Metadata = { title: "New record" };

export default function NewEntryPage(props: PageProps<"/log/new">) {
  return (
    <div className="mx-auto max-w-2xl">
      <Suspense fallback={<PageSkeleton />}>
        <NewEntry searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function NewEntry({ searchParams }: { searchParams: PageProps<"/log/new">["searchParams"] }) {
  const sp = await searchParams;
  const type = oneOf(param(sp, "type"), ["spray", "stock_ab"] as const) ?? "spray";
  const productId = param(sp, "product");
  const [today, products, lastStock, lastSpray] = await Promise.all([getToday(), getProducts(), getActivities({ type: "stock_ab" }), getActivities({ type: "spray" })]);
  const meta = ENTRY_META[type];
  return (
    <>
      <PageHeader title={meta.label} subtitle={meta.malay} />
      {/* Remount when the URL preselects a product, so stale form state can't win. */}
      <ActivityForm
        key={`${type}-${productId ?? ""}`}
        type={type}
        products={products}
        defaults={{ date: today, time: nowTime(), productId }}
        lastStockAb={lastStock[0]?.type === "stock_ab" ? lastStock[0].stockAb : undefined}
        lastPolybags={lastSpray[0]?.type === "spray" ? lastSpray[0].spray.polybags : undefined}
        cancelHref="/log"
      />
    </>
  );
}
