import Link from "next/link";
import type { Metadata } from "next";
import { Suspense } from "react";
import { Plus, ShoppingBasket } from "lucide-react";
import { ButtonLink, Card, EmptyState, PageHeader, PageSkeleton, SectionTitle } from "@/components/ui";
import { getSupplies, type SupplyRow } from "@/lib/data";
import { formatQty } from "@/lib/format";
import { CATEGORIES, CATEGORY_LABEL, CATEGORY_NOTE } from "@/lib/labels";
import { friendlyQty } from "@/lib/units";

export const metadata: Metadata = { title: "Main Supplies" };

export default function SuppliesPage() {
  return (
    <>
      <PageHeader
        title="Main Supplies"
        subtitle="What was bought and how much is left"
        action={
          <div className="flex gap-2">
            <ButtonLink href="/supplies/new" variant="secondary">
              <Plus className="size-4" /> Product
            </ButtonLink>
            <ButtonLink href="/supplies/buy">
              <ShoppingBasket className="size-4" /> Log a purchase
            </ButtonLink>
          </div>
        }
      />
      <Suspense fallback={<PageSkeleton />}>
        <Supplies />
      </Suspense>
    </>
  );
}

async function Supplies() {
  const rows = await getSupplies();
  return (
    <div className="space-y-6">
      {CATEGORIES.map((c) => {
        const items = rows
          .filter((r) => r.product.category === c)
          .sort((a, z) => Number(z.stock.purchases > 0) - Number(a.stock.purchases > 0) || a.product.name.localeCompare(z.product.name));
        return (
          <section key={c}>
            <SectionTitle>
              {CATEGORY_LABEL[c]} <span className="font-normal text-muted">· {CATEGORY_NOTE[c]}</span>
            </SectionTitle>
            {items.length === 0 ? (
              <EmptyState>
                Nothing yet. <Link href={`/supplies/new?category=${c}`} className="text-accent underline">Add a product</Link>
              </EmptyState>
            ) : (
              <Card>
                <ul className="divide-y divide-line">
                  {items.map((r) => (
                    <SupplyLine key={r.product.id} row={r} />
                  ))}
                </ul>
              </Card>
            )}
          </section>
        );
      })}
    </div>
  );
}

function SupplyLine({ row: { product: p, stock: s, uses } }: { row: SupplyRow }) {
  const low = s.purchases > 0 && (s.ab ? Math.min(s.ab.aLeftKg, s.ab.bLeftKg) <= 0 : s.left <= 0);
  return (
    <li>
      <Link href={`/supplies/${p.id}`} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-medium">{p.name}</p>
          <p className="truncate text-sm text-ink-2">
            {uses ? `Used in ${uses} record${uses === 1 ? "" : "s"}` : "Not used yet"}
            {p.phiDays !== undefined && ` · ${p.phiDays}-day wait`}
          </p>
        </div>
        <div className="shrink-0 text-right">
          {s.purchases === 0 ? (
            <p className="text-sm text-muted">No purchase logged</p>
          ) : s.ab ? (
            <>
              <p className={`tabular text-[15px] font-medium ${low ? "text-warn-ink" : ""}`}>
                A {formatQty(s.ab.aLeftKg, "kg")} · B {formatQty(s.ab.bLeftKg, "kg")}
              </p>
              <p className="text-sm text-muted">left of {formatQty(s.bought, "set")}</p>
            </>
          ) : (
            <>
              <p className={`tabular text-[15px] font-medium ${low ? "text-warn-ink" : ""}`}>{friendlyQty(s.left, p.unit)} left</p>
              <p className="text-sm text-muted">of {friendlyQty(s.bought, p.unit)} bought</p>
            </>
          )}
        </div>
      </Link>
    </li>
  );
}
