"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { saveActivity } from "@/app/actions";
import { STOCK_TANK_L, TOTAL_POLYBAGS } from "@/lib/labels";
import type { Activity, ActivityType, Item, Product, StockAbDetails } from "@/lib/types";
import { FormError, FormField, Input, Section, Select, SubmitButton, Textarea, useFormAction } from "./form-ui";
import { PhotoPicker } from "./photo-picker";

const TARGETS = ["Thrips", "Kulat", "Tungau", "Ulat", "Lalat putih", "Kutu daun"];

type Err = (name: string) => string | undefined;

// Racun + Foliar and Stock AB records (new and edit).
export function ActivityForm({
  type,
  activity,
  products,
  defaults,
  lastStockAb,
  lastPolybags,
  cancelHref,
}: {
  type: ActivityType;
  activity?: Activity;
  products: Product[];
  defaults: { date: string; time: string; productId?: string };
  lastStockAb?: StockAbDetails;
  lastPolybags?: number;
  cancelHref: string;
}) {
  const { state, onSubmit, onInput, err, pending } = useFormAction(saveActivity);
  const date = activity ? activity.occurredAt.slice(0, 10) : defaults.date;
  const time = activity ? activity.occurredAt.slice(11, 16) : defaults.time;

  return (
    <form onSubmit={onSubmit} onInput={onInput} className="space-y-4" noValidate>
      {activity && <input type="hidden" name="id" value={activity.id} />}
      <input type="hidden" name="type" value={type} />
      <FormError state={state} />

      <Section title="When">
        <div className="grid grid-cols-2 gap-3">
          <FormField label="Date" error={err("date")}>
            <Input type="date" name="date" defaultValue={date} error={err("date")} />
          </FormField>
          <FormField label="Time" error={err("time")}>
            <Input type="time" name="time" defaultValue={time} error={err("time")} />
          </FormField>
        </div>
      </Section>

      {type === "spray" ? (
        <Section title="What was mixed and sprayed">
          <ItemRows
            field="item"
            label="Racun or foliar"
            products={products.filter((p) => p.category === "racun" || p.category === "foliar")}
            initial={activity?.type === "spray" ? activity.spray.items : defaults.productId ? [{ productId: defaults.productId, quantity: 0, unit: "" }] : []}
            minRows={1}
            err={err}
            addLabel="Add another product"
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Water (litres)" hint="All the water it was mixed with" error={err("waterL")}>
              <Input name="waterL" inputMode="decimal" defaultValue={activity?.type === "spray" ? activity.spray.waterL : undefined} placeholder="e.g. 200" error={err("waterL")} />
            </FormField>
            <FormField label="Total poly bags" hint="How many were sprayed" error={err("polybags")}>
              <Input
                name="polybags"
                inputMode="numeric"
                defaultValue={activity?.type === "spray" ? activity.spray.polybags : (lastPolybags ?? TOTAL_POLYBAGS)}
                error={err("polybags")}
              />
            </FormField>
            <FormField label="Pest / reason" hint="Optional" error={err("target")}>
              <Input name="target" list="targets" defaultValue={activity?.type === "spray" ? activity.spray.target : undefined} error={err("target")} />
              <datalist id="targets">
                {TARGETS.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </FormField>
          </div>
        </Section>
      ) : (
        <StockAbFields details={activity?.type === "stock_ab" ? activity.stockAb : undefined} last={lastStockAb} products={products} err={err} />
      )}

      <Section title="Photos & notes">
        <PhotoPicker existing={activity?.photos} error={err("photos")} />
        <FormField label="Notes" error={err("notes")}>
          <Textarea name="notes" defaultValue={activity?.notes} placeholder="Anything worth remembering" error={err("notes")} />
        </FormField>
      </Section>

      <div className="flex items-center gap-3 pt-1">
        <SubmitButton pending={pending} className="flex-1 sm:flex-none">
          {activity ? "Save changes" : "Save record"}
        </SubmitButton>
        <Link href={cancelHref} className="inline-flex h-12 items-center rounded-xl px-5 text-base text-ink-2 hover:bg-surface-2">
          Cancel
        </Link>
      </div>
    </form>
  );
}

function StockAbFields({ details, last, products, err }: { details?: StockAbDetails; last?: StockAbDetails; products: Product[]; err: Err }) {
  // A new mix starts from the previous one's recipe.
  const start = details ?? last;
  const ab = products.filter((p) => p.category === "baja_ab");
  return (
    <Section title="Stock AB">
      {!details && last && <p className="-mt-2 text-sm text-muted">Filled in from the last mix. Change anything that&apos;s different.</p>}
      {ab.length > 1 ? (
        <FormField label="Baja AB" error={err("abProductId")}>
          <Select name="abProductId" defaultValue={start?.productId ?? ab[0].id} error={err("abProductId")}>
            {ab.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </FormField>
      ) : (
        ab[0] && <input type="hidden" name="abProductId" value={ab[0].id} />
      )}
      {(["A", "B"] as const).map((tank) => {
        const kg = tank === "A" ? "aKg" : "bKg";
        const water = tank === "A" ? "waterL" : "bWaterL";
        return (
          <div key={tank} className="space-y-3 rounded-xl border border-line p-3">
            <p className="text-[15px] font-semibold">Tank {tank}</p>
            <div className="grid grid-cols-2 gap-3">
              <FormField label={`${tank} (kg)`} error={err(kg)}>
                <Input name={kg} inputMode="decimal" defaultValue={start?.[kg]} error={err(kg)} />
              </FormField>
              <FormField label="Water (L)" error={err(water)}>
                <Input name={water} inputMode="decimal" defaultValue={start?.[water] ?? STOCK_TANK_L} error={err(water)} />
              </FormField>
            </div>
            <div>
              <p className="mb-1.5 text-sm font-medium text-ink-2">Baja Tambahan in {tank}</p>
              <ItemRows
                field={tank === "A" ? "extra" : "extraB"}
                label={`Baja Tambahan in ${tank}`}
                products={products.filter((p) => p.category === "baja_tambahan")}
                initial={(tank === "A" ? start?.extras : start?.extrasB) ?? []}
                minRows={0}
                err={err}
                addLabel="Add Baja Tambahan"
              />
            </div>
          </div>
        );
      })}
    </Section>
  );
}

// Product + amount rows. Amounts are in each product's own unit.
function ItemRows({
  field,
  label,
  products,
  initial,
  minRows,
  err,
  addLabel,
}: {
  field: string;
  label: string;
  products: Product[];
  initial: Item[];
  minRows: number;
  err: Err;
  addLabel: string;
}) {
  // Starting rows get negative keys; rows added later count up from 0.
  const nextKey = useRef(0);
  const [rows, setRows] = useState(() => {
    const start = initial.map((x) => ({ productId: x.productId, qty: x.quantity ? String(x.quantity) : "" }));
    while (start.length < minRows) start.push({ productId: "", qty: "" });
    return start.map((r, i) => ({ ...r, key: -1 - i }));
  });
  const unitOf = (id: string) => products.find((p) => p.id === id)?.unit;
  const set = (key: number, patch: Partial<(typeof rows)[number]>) => setRows((list) => list.map((x) => (x.key === key ? { ...x, ...patch } : x)));

  return (
    <div>
      <div className="space-y-2">
        {rows.map((r) => (
          <div key={r.key} className="flex items-center gap-2">
            <Select name={`${field}ProductId`} aria-label={label} value={r.productId} onChange={(e) => set(r.key, { productId: e.target.value })} className="min-w-0 flex-1">
              <option value="">Choose…</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
            <div className="relative w-28 shrink-0">
              <Input name={`${field}Qty`} aria-label="Amount" inputMode="decimal" value={r.qty} onChange={(e) => set(r.key, { qty: e.target.value })} className="pr-12" />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted">{unitOf(r.productId) ?? ""}</span>
            </div>
            <button
              type="button"
              onClick={() => setRows((list) => list.filter((x) => x.key !== r.key))}
              aria-label="Remove row"
              disabled={rows.length <= minRows}
              className="grid size-11 shrink-0 place-items-center rounded-xl text-muted hover:bg-surface-2 hover:text-ink disabled:opacity-30"
            >
              <X className="size-4" />
            </button>
          </div>
        ))}
      </div>
      {err(field) && <p className="mt-1 text-sm text-problem">{err(field)}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
        <button
          type="button"
          onClick={() => setRows((list) => [...list, { key: nextKey.current++, productId: "", qty: "" }])}
          className="inline-flex min-h-11 items-center gap-1.5 text-[15px] font-medium text-accent"
        >
          <Plus className="size-4" /> {addLabel}
        </button>
        <Link href="/supplies/new" className="text-sm text-ink-2 underline-offset-2 hover:underline">
          Not in the list? Add it to Main Supplies
        </Link>
      </div>
    </div>
  );
}
