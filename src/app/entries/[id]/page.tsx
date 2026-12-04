import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, Pencil } from "lucide-react";
import { PhotoGallery } from "@/components/photo-tile";
import { ButtonLink, Card, Field, PageSkeleton, RawMessage, TypeIcon } from "@/components/ui";
import { getActivity, getProducts, getToday } from "@/lib/data";
import { dayKey, formatFull, formatLong, formatTime, relativeDay } from "@/lib/dates";
import { describeActivity } from "@/lib/describe";
import { ENTRY_META } from "@/lib/entry-meta";
import { formatQty } from "@/lib/format";
import { CATEGORY_LABEL } from "@/lib/labels";
import { friendlyQty } from "@/lib/units";
import type { Activity, Item, Product } from "@/lib/types";

export default function EntryPage(props: PageProps<"/entries/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <EntryDetail params={props.params} />
    </Suspense>
  );
}

async function EntryDetail({ params }: { params: PageProps<"/entries/[id]">["params"] }) {
  const { id } = await params;
  const activity = await getActivity(id);
  if (!activity) notFound();
  const [today, products] = await Promise.all([getToday(), getProducts()]);
  const { title } = describeActivity(activity, products);
  const key = dayKey(activity.occurredAt);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-center justify-between">
        <Link href="/timeline" className="inline-flex items-center gap-1.5 text-sm text-ink-2 hover:text-ink">
          <ArrowLeft className="size-4" /> Timeline
        </Link>
        <ButtonLink href={`/entries/${activity.id}/edit`} variant="secondary">
          <Pencil className="size-4" /> Edit
        </ButtonLink>
      </div>

      <header className="flex items-center gap-4">
        <TypeIcon type={activity.type} size="lg" />
        <div className="min-w-0">
          <p className="text-sm font-medium text-ink-2">{ENTRY_META[activity.type].label}</p>
          <h1 className="mt-0.5 text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="text-[15px] text-ink-2">
            {formatFull(key)} · {formatTime(activity.occurredAt)} ({relativeDay(key, today).toLowerCase()})
          </p>
        </div>
      </header>

      <Card className="p-4">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-4">
          <Details activity={activity} products={products} today={today} />
        </dl>
        {activity.notes && (
          <div className="mt-4 border-t border-line pt-3">
            <Field label="Notes">{activity.notes}</Field>
          </div>
        )}
      </Card>

      <PhotoGallery photos={activity.photos} />
      {activity.rawMessage && <RawMessage text={activity.rawMessage} />}
    </div>
  );
}

function Items({ items, products }: { items: Item[]; products: Product[] }) {
  if (items.length === 0) return <>None</>;
  return (
    <>
      {items.map((x, i) => {
        const p = products.find((y) => y.id === x.productId);
        return (
          <span key={i} className="block">
            {p ? (
              <Link href={`/supplies/${p.id}`} className="text-accent hover:underline">
                {p.name}
              </Link>
            ) : (
              "Unknown product"
            )}{" "}
            {friendlyQty(x.quantity, x.unit)}
            {p && <span className="text-muted"> · {CATEGORY_LABEL[p.category]}</span>}
          </span>
        );
      })}
    </>
  );
}

function Details({ activity, products, today }: { activity: Activity; products: Product[]; today: string }) {
  if (activity.type === "spray") {
    const s = activity.spray;
    const safeNow = s.safeHarvestOn <= today;
    return (
      <>
        <div className="col-span-2">
          <Field label="Mixed together">
            <Items items={s.items} products={products} />
          </Field>
        </div>
        <Field label="Water">{s.waterL !== undefined ? formatQty(s.waterL, "L") : undefined}</Field>
        <Field label="Polybags sprayed">{s.polybags?.toLocaleString("en-MY")}</Field>
        <Field label="Pest / reason">{s.target}</Field>
        <div className="col-span-2">
          <Field label="Safe to harvest from">
            <span className={safeNow ? "text-good-ink" : "font-medium text-warn-ink"}>
              {formatLong(s.safeHarvestOn)} ({safeNow ? "safe now" : relativeDay(s.safeHarvestOn, today).toLowerCase()})
            </span>
          </Field>
        </div>
      </>
    );
  }
  const t = activity.stockAb;
  const ab = products.find((p) => p.id === t.productId);
  return (
    <>
      <Field label="Tank A">
        {formatQty(t.aKg, "kg")} + {formatQty(t.waterL, "L")} water
      </Field>
      <Field label="Tank B">
        {formatQty(t.bKg, "kg")} + {formatQty(t.bWaterL, "L")} water
      </Field>
      <Field label="From stock">
        {ab ? (
          <Link href={`/supplies/${ab.id}`} className="text-accent hover:underline">
            {ab.name}
          </Link>
        ) : undefined}
      </Field>
      <div className="col-span-2">
        <Field label="Baja Tambahan in A">
          <Items items={t.extras} products={products} />
        </Field>
      </div>
      <div className="col-span-2">
        <Field label="Baja Tambahan in B">
          <Items items={t.extrasB} products={products} />
        </Field>
      </div>
    </>
  );
}
