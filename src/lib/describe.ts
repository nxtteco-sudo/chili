import { addDays } from "./dates";
import { PERIOD_LABEL } from "./labels";
import { formatQty } from "./format";
import { friendlyQty } from "./units";
import type { Activity, Item, Product, Purchase, Reading, Sample } from "./types";

// One-line title + detail for lists, shared by the dashboard and the bot.

const nameOf = (products: Product[], id: string) => products.find((p) => p.id === id)?.name ?? "Unknown product";

export const itemText = (x: Item, products: Product[]) => `${nameOf(products, x.productId)} ${friendlyQty(x.quantity, x.unit)}`;

export function describeActivity(a: Activity, products: Product[]) {
  if (a.type === "spray") {
    const s = a.spray;
    return {
      title: s.items.map((x) => nameOf(products, x.productId)).join(" + ") || "Racun + Foliar",
      detail: [
        s.items.map((x) => friendlyQty(x.quantity, x.unit)).join(" + "),
        s.waterL && `${formatQty(s.waterL, "L")} water`,
        s.polybags && `${s.polybags.toLocaleString("en-MY")} polybags`,
        s.target,
      ]
        .filter(Boolean)
        .join(" · "),
    };
  }
  const t = a.stockAb;
  return {
    title: `Stock AB: A ${formatQty(t.aKg, "kg")} + B ${formatQty(t.bKg, "kg")}`,
    detail: [
      t.waterL === t.bWaterL ? `${formatQty(t.waterL, "L")} each tank` : `A ${formatQty(t.waterL, "L")} · B ${formatQty(t.bWaterL, "L")} water`,
      t.extras.length > 0 && `A + ${t.extras.map((x) => itemText(x, products)).join(", ")}`,
      t.extrasB.length > 0 && `B + ${t.extrasB.map((x) => itemText(x, products)).join(", ")}`,
    ]
      .filter(Boolean)
      .join(" · "),
  };
}

export function describeReading(r: Reading) {
  const values = [
    r.litres !== undefined && formatQty(r.litres, "L"),
    r.minutes !== undefined && `${formatQty(r.minutes, "min")}`,
    r.ec !== undefined && `EC ${r.ec}`,
    r.ph !== undefined && `pH ${r.ph}`,
  ]
    .filter(Boolean)
    .join(" · ");
  if (r.kind === "drip") return { title: `Daily drip · ${values}`, detail: r.notes || "Water going to the plants" };
  const bags = r.samples?.length ?? 0;
  return {
    title: `Polybag ${r.period ? PERIOD_LABEL[r.period].toLowerCase() : ""} · ${bags > 1 ? "avg " : ""}${values}${bags > 1 ? ` (${bags} bags)` : ""}`.replace("  ", " "),
    detail: r.notes || "Measured at the polybag",
  };
}

export function describePurchase(p: Purchase, products: Product[]) {
  return `${nameOf(products, p.productId)} +${friendlyQty(p.quantity, p.unit)}`;
}

// Harvest has to wait for the longest racun waiting period in the mix.
export function safeHarvestOn(day: string, items: Item[], products: Product[]) {
  const wait = Math.max(0, ...items.map((x) => products.find((p) => p.id === x.productId)?.phiDays ?? 0));
  return addDays(day, wait);
}

// Average of the polybags that have a value, to 2 decimals.
export function average(values: (number | undefined)[]) {
  const got = values.filter((v): v is number => v !== undefined);
  return got.length ? Math.round((got.reduce((s, v) => s + v, 0) / got.length) * 100) / 100 : undefined;
}

export const sampleText = (s: Sample) => [s.ec !== undefined && `EC ${s.ec}`, s.ph !== undefined && `pH ${s.ph}`].filter(Boolean).join(" · ");
