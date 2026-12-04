import { AB_SET_KG } from "./labels";
import { convertQty } from "./units";
import type { Activity, Item, Product, Purchase } from "./types";

export type Stock = {
  bought: number; // in the product's own unit (sets for Baja AB)
  used: number;
  left: number; // can go negative if a purchase wasn't logged
  purchases: number;
  // Baja AB only: A and B are used separately, in kg.
  ab?: { boughtKg: number; aUsedKg: number; bUsedKg: number; aLeftKg: number; bLeftKg: number };
};

// Which Baja AB product a Stock AB record took its kg from. Older records
// without one count against the only AB product, if there is just one.
export function abProductOf(a: Extract<Activity, { type: "stock_ab" }>, products: Product[]) {
  if (a.stockAb.productId) return a.stockAb.productId;
  const ab = products.filter((p) => p.category === "baja_ab");
  return ab.length === 1 ? ab[0].id : undefined;
}

// Every product an activity used (racun / foliar in a spray, Baja Tambahan in Stock AB).
export function itemsOf(a: Activity): Item[] {
  return a.type === "spray" ? a.spray.items : [...a.stockAb.extras, ...a.stockAb.extrasB];
}

// Stock left = everything bought minus everything used in records.
export function stockOf(product: Product, purchases: Purchase[], activities: Activity[], products: Product[]): Stock {
  const mine = purchases.filter((p) => p.productId === product.id);
  const bought = mine.reduce((sum, p) => sum + (convertQty(p.quantity, p.unit, product.unit) ?? 0), 0);

  if (product.category === "baja_ab") {
    let a = 0;
    let b = 0;
    for (const x of activities)
      if (x.type === "stock_ab" && abProductOf(x, products) === product.id) {
        a += x.stockAb.aKg;
        b += x.stockAb.bKg;
      }
    const boughtKg = bought * AB_SET_KG; // per side
    const used = (a + b) / (2 * AB_SET_KG);
    return {
      bought,
      used,
      left: bought - used,
      purchases: mine.length,
      ab: { boughtKg, aUsedKg: a, bUsedKg: b, aLeftKg: boughtKg - a, bLeftKg: boughtKg - b },
    };
  }

  let used = 0;
  for (const a of activities)
    for (const item of itemsOf(a)) if (item.productId === product.id) used += convertQty(item.quantity, item.unit, product.unit) ?? 0;
  return { bought, used, left: bought - used, purchases: mine.length };
}
