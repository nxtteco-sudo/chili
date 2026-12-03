"use client";

import Link from "next/link";
import { useState } from "react";
import { savePurchase, saveProduct } from "@/app/actions";
import { AB_SET_KG, CATEGORIES, CATEGORY_LABEL, CATEGORY_NOTE, UNITS } from "@/lib/labels";
import type { Category, Product } from "@/lib/types";
import { FormError, FormField, Input, Section, Segmented, Select, SubmitButton, Textarea, useFormAction } from "./form-ui";

export function ProductForm({
  product,
  defaultCategory,
  used,
  returnTo,
  cancelHref,
}: {
  product?: Product;
  defaultCategory: Category;
  used?: boolean;
  returnTo?: string;
  cancelHref: string;
}) {
  const { state, onSubmit, onInput, err, pending } = useFormAction(saveProduct);
  const [category, setCategory] = useState<Category>(product?.category ?? defaultCategory);

  return (
    <form onSubmit={onSubmit} onInput={onInput} className="space-y-4" noValidate>
      {product && <input type="hidden" name="id" value={product.id} />}
      {returnTo && <input type="hidden" name="returnTo" value={returnTo} />}
      <FormError state={state} />

      <Section title="Product">
        <div>
          <p className="mb-1.5 text-sm font-medium text-ink-2">Category</p>
          <Segmented name="category" value={category} onChange={setCategory} options={CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))} />
          <p className="mt-1.5 text-sm text-muted">{CATEGORY_NOTE[category]}</p>
          {err("category") && <p className="mt-1 text-sm text-problem">{err("category")}</p>}
        </div>
        <FormField label="Name (as on the bottle / bag)" error={err("name")}>
          <Input name="name" defaultValue={product?.name} error={err("name")} />
        </FormField>
        {category === "baja_ab" ? (
          <p className="text-sm text-ink-2">Counted in sets. 1 set = A {AB_SET_KG} kg + B {AB_SET_KG} kg.</p>
        ) : (
          <FormField label="Measured in" hint={used ? "Already in records, so the unit stays the same" : "The unit used when logging it"} error={err("unit")}>
            <Select name="unit" defaultValue={product?.unit ?? (category === "baja_tambahan" ? "kg" : "ml")} disabled={used} error={err("unit")}>
              {UNITS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </Select>
            {used && <input type="hidden" name="unit" value={product?.unit} />}
          </FormField>
        )}
        {category === "racun" && (
          <>
            <FormField label="Active ingredient" hint="Optional, from the label. Used for the rotation check." error={err("activeIngredient")}>
              <Input name="activeIngredient" defaultValue={product?.activeIngredient} error={err("activeIngredient")} />
            </FormField>
            <FormField label="Waiting period before harvest (days)" hint="Tempoh selamat, printed on the label. Used for the harvest warning." error={err("phiDays")}>
              <Input name="phiDays" inputMode="numeric" defaultValue={product?.phiDays} error={err("phiDays")} />
            </FormField>
          </>
        )}
        <FormField label="Notes" error={err("notes")}>
          <Textarea name="notes" defaultValue={product?.notes} className="min-h-20" error={err("notes")} />
        </FormField>
      </Section>

      <div className="flex items-center gap-3 pt-1">
        <SubmitButton pending={pending} className="flex-1 sm:flex-none">
          {product ? "Save changes" : "Add product"}
        </SubmitButton>
        <Link href={cancelHref} className="inline-flex h-12 items-center rounded-xl px-5 text-base text-ink-2 hover:bg-surface-2">
          Cancel
        </Link>
      </div>
    </form>
  );
}

// Something bought. The amount can be typed in a matching unit (1 L for a product measured in ml).
export function PurchaseForm({ products, defaultProductId, today, cancelHref }: { products: Product[]; defaultProductId?: string; today: string; cancelHref: string }) {
  const { state, onSubmit, onInput, err, pending } = useFormAction(savePurchase);
  const [productId, setProductId] = useState(defaultProductId ?? "");
  const product = products.find((p) => p.id === productId);
  const units = !product ? [] : product.unit === "set" ? ["set"] : product.unit === "ml" || product.unit === "L" ? ["ml", "L"] : ["g", "kg"];

  return (
    <form onSubmit={onSubmit} onInput={onInput} className="space-y-4" noValidate>
      <FormError state={state} />
      <Section title="What was bought">
        <FormField label="Product" error={err("productId")}>
          <Select name="productId" value={productId} onChange={(e) => setProductId(e.target.value)} error={err("productId")}>
            <option value="">Choose…</option>
            {CATEGORIES.map((c) => (
              <optgroup key={c} label={CATEGORY_LABEL[c]}>
                {products
                  .filter((p) => p.category === c)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </Select>
        </FormField>
        <Link href="/supplies/new?return=/supplies/buy" className="inline-block text-sm text-accent hover:underline">
          New product? Add it first
        </Link>
        <div className="grid grid-cols-2 gap-3">
          <FormField label="Amount" hint={product?.unit === "set" ? `1 set = A ${AB_SET_KG} kg + B ${AB_SET_KG} kg` : undefined} error={err("quantity")}>
            <Input name="quantity" inputMode="decimal" error={err("quantity")} />
          </FormField>
          <FormField label="Unit" error={err("unit")}>
            <Select key={product?.id ?? ""} name="unit" defaultValue={product?.unit === "L" ? "L" : product?.unit === "kg" ? "kg" : units[0]} error={err("unit")}>
              {units.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </Select>
          </FormField>
        </div>
        <FormField label="Date bought" error={err("date")}>
          <Input type="date" name="date" defaultValue={today} error={err("date")} />
        </FormField>
      </Section>
      <div className="flex items-center gap-3 pt-1">
        <SubmitButton pending={pending} className="flex-1 sm:flex-none">
          Save purchase
        </SubmitButton>
        <Link href={cancelHref} className="inline-flex h-12 items-center rounded-xl px-5 text-base text-ink-2 hover:bg-surface-2">
          Cancel
        </Link>
      </div>
    </form>
  );
}
