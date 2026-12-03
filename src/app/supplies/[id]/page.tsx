import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, Pencil, ShoppingBasket } from "lucide-react";
import { deletePurchase } from "@/app/actions";
import { ActivityRow } from "@/components/activity-row";
import { DeleteButton } from "@/components/form-ui";
import { ButtonLink, Card, EmptyState, Field, PageSkeleton, SectionTitle } from "@/components/ui";
import { getActivities, getProduct, getProducts, getPurchases, getSupplies } from "@/lib/data";
import { dayKey, formatLong } from "@/lib/dates";
import { formatQty } from "@/lib/format";
import { AB_SET_KG, CATEGORY_LABEL } from "@/lib/labels";
import { friendlyQty } from "@/lib/units";

export default function SupplyPage(props: PageProps<"/supplies/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SupplyDetail params={props.params} />
    </Suspense>
  );
}

async function SupplyDetail({ params }: { params: PageProps<"/supplies/[id]">["params"] }) {
  const { id } = await params;
  const product = await getProduct(id);
  if (!product) notFound();
  const [products, purchases, history, supplies] = await Promise.all([getProducts(), getPurchases({ productId: id }), getActivities({ productId: id }), getSupplies()]);
  const s = supplies.find((x) => x.product.id === id)!.stock;
  const ab = product.category === "baja_ab";

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex items-center justify-between gap-2">
        <Link href="/supplies" className="inline-flex items-center gap-1.5 text-sm text-ink-2 hover:text-ink">
          <ArrowLeft className="size-4" /> Main Supplies
        </Link>
        <div className="flex gap-2">
          <ButtonLink href={`/supplies/${product.id}/edit`} variant="secondary">
            <Pencil className="size-4" /> Edit
          </ButtonLink>
          <ButtonLink href={`/supplies/buy?product=${product.id}`}>
            <ShoppingBasket className="size-4" /> Bought more
          </ButtonLink>
        </div>
      </div>

      <header>
        <p className="text-sm font-medium text-ink-2">{CATEGORY_LABEL[product.category]}</p>
        <h1 className="mt-0.5 text-2xl font-semibold tracking-tight">{product.name}</h1>
      </header>

      <Card className="p-4">
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          {ab && s.ab ? (
            <>
              <Field label="A left">{formatQty(s.ab.aLeftKg, "kg")}</Field>
              <Field label="B left">{formatQty(s.ab.bLeftKg, "kg")}</Field>
              <Field label="Bought">
                {formatQty(s.bought, "set")} (A {formatQty(s.ab.boughtKg, "kg")} + B {formatQty(s.ab.boughtKg, "kg")})
              </Field>
              <Field label="A used">{formatQty(s.ab.aUsedKg, "kg")}</Field>
              <Field label="B used">{formatQty(s.ab.bUsedKg, "kg")}</Field>
              <Field label="1 set">
                A {AB_SET_KG} kg + B {AB_SET_KG} kg
              </Field>
            </>
          ) : (
            <>
              <Field label="Left">{s.purchases ? friendlyQty(s.left, product.unit) : "No purchase logged"}</Field>
              <Field label="Bought">{friendlyQty(s.bought, product.unit)}</Field>
              <Field label="Used">{friendlyQty(s.used, product.unit)}</Field>
              <Field label="Measured in">{product.unit}</Field>
              {product.activeIngredient && <Field label="Active ingredient">{product.activeIngredient}</Field>}
              {product.category === "racun" && <Field label="Waiting period">{product.phiDays !== undefined ? `${product.phiDays} days` : "Not set"}</Field>}
            </>
          )}
        </dl>
        {product.notes && (
          <div className="mt-4 border-t border-line pt-3">
            <Field label="Notes">{product.notes}</Field>
          </div>
        )}
      </Card>

      <section>
        <SectionTitle>Purchases</SectionTitle>
        {purchases.length === 0 ? (
          <EmptyState>No purchase logged yet.</EmptyState>
        ) : (
          <Card>
            <ul className="divide-y divide-line">
              {purchases.map((p) => (
                <li key={p.id} className="flex items-center gap-3 px-4 py-2.5">
                  <span className="flex-1 text-[15px]">
                    +{friendlyQty(p.quantity, p.unit)}
                    {ab && <span className="text-muted"> (A {formatQty(p.quantity * AB_SET_KG, "kg")} + B {formatQty(p.quantity * AB_SET_KG, "kg")})</span>}
                  </span>
                  <span className="text-sm text-ink-2">{formatLong(dayKey(p.occurredAt))}</span>
                  <DeleteButton action={deletePurchase} fields={{ id: p.id }} label="" confirmText="Delete this purchase?" className="px-3" />
                </li>
              ))}
            </ul>
          </Card>
        )}
      </section>

      <section>
        <SectionTitle>Used in</SectionTitle>
        {history.length === 0 ? (
          <EmptyState>Not used in any record yet.</EmptyState>
        ) : (
          <Card>
            <div className="divide-y divide-line">
              {history.map((a) => (
                <ActivityRow key={a.id} activity={a} products={products} dateLabel={formatLong(dayKey(a.occurredAt))} />
              ))}
            </div>
          </Card>
        )}
      </section>
    </div>
  );
}
