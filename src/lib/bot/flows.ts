import { randomUUID } from "node:crypto";
import { FARM_TZ, addDays, atTime, dayKey, formatShort } from "@/lib/dates";
import { average, itemText, safeHarvestOn, sampleText } from "@/lib/describe";
import { formatQty } from "@/lib/format";
import { AB_SET_KG, CATEGORIES, CATEGORY_LABEL, MAX_BAGS, PERIOD_MALAY, TOTAL_POLYBAGS, STOCK_TANK_L, UNITS, periodOfTime } from "@/lib/labels";
import { convertQty, friendlyQty, parseAmount } from "@/lib/units";
import type { Category, Item, Period, Product, Sample } from "@/lib/types";
import type { Catalog, Save } from "./store";

// Guided "one question at a time" flows for Main Supplies and the 5 Records.
// Each step shows a question with quick-pick buttons and also accepts typing.
// Wording is Malay first with English in brackets.

export type Draft = Record<string, unknown>;
export type FlowCtx = { draft: Draft; catalog: Catalog; today: string; nowTime: string };
export type Option = { label: string; value: string; wide?: boolean }; // wide: a button on its own row

export const SKIP = "__skip";
export const DONE = "__done";
const ADD = "__add";
const NEW = "__new:";

type Parsed = { value: unknown } | { error: string };

export type Step = {
  key: string;
  // Not needed this time (e.g. the unit of a product that already has one).
  skip?: (fc: FlowCtx) => boolean;
  // Answered without asking (e.g. there is only one Baja AB product).
  auto?: (fc: FlowCtx) => { value: unknown } | undefined;
  // form: a block to copy, fill in and send back (Stock AB).
  ask: (fc: FlowCtx) => { text: string; options?: Option[]; form?: string };
  // Turns a tapped button's value or typed text into the answer. Must not change the draft.
  parse?: (text: string, fc: FlowCtx) => Parsed;
  // Stores the answer (default: draft[key] = value).
  apply?: (fc: FlowCtx, value: unknown) => void;
  // Go back to an earlier step, e.g. "add another product".
  after?: (fc: FlowCtx) => { goto: string; clear: string[] } | undefined;
  // This step takes photos (Problem).
  photo?: boolean;
  // Buttons tick on / off (kept in draft.picked) until the DONE button is tapped.
  multi?: boolean;
};

export type FlowId = "supply" | "stock_ab" | "drip" | "polybag" | "spray" | "problem";

export type Flow = {
  id: FlowId;
  title: string;
  steps: Step[];
  summary: (fc: FlowCtx) => string;
  build: (fc: FlowCtx) => Save;
};

// Products typed in during a flow are kept in the draft and saved with the record.
const newProducts = (draft: Draft) => (draft.newProducts as Product[] | undefined) ?? [];

const clock = new Intl.DateTimeFormat("en-GB", { timeZone: FARM_TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

export const makeCtx = (draft: Draft, catalog: Catalog): FlowCtx => ({
  draft,
  catalog: newProducts(draft).length ? { ...catalog, products: [...catalog.products, ...newProducts(draft)] } : catalog,
  today: dayKey(new Date()),
  nowTime: clock.format(new Date()),
});

// ── Small helpers ──────────────────────────────────────────────────────────

const number = (max: number, example = "20") => (t: string): Parsed => {
  const n = Number(t.replace(/[^\d.,]/g, "").replace(",", "."));
  return Number.isFinite(n) && n > 0 && n <= max ? { value: n } : { error: `Taip nombor sahaja, contoh: ${example} (numbers only)` };
};
const text = (max: number) => (t: string): Parsed =>
  t.trim().length === 0 ? { error: "Taip sesuatu. (Type something.)" } : t.trim().length <= max ? { value: t.trim() } : { error: "Terlalu panjang. (Too long.)" };

const chunk = <T,>(list: T[], size: number) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, i * size + size));
export const rows = (options: Option[], perRow = 2) => [
  ...chunk(options.filter((o) => !o.wide), perRow),
  ...options.filter((o) => o.wide).map((o) => [o]),
];

const lines = (...l: (string | false | undefined | null)[]) => l.filter(Boolean).join("\n");
const round = (n: number) => Math.round(n * 1000) / 1000;
const unique = <T,>(list: T[]) => [...new Set(list)];

const productById = (fc: FlowCtx, id: unknown) => fc.catalog.products.find((p) => p.id === id);

// Finds a product by id, exact name or a unique part of the name.
function matchProduct(t: string, pool: Product[]): { product: Product } | { error: string } | undefined {
  const exact = pool.find((p) => p.id === t || p.name.toLowerCase() === t.trim().toLowerCase());
  if (exact) return { product: exact };
  const hits = pool.filter((p) => p.name.toLowerCase().includes(t.trim().toLowerCase()));
  if (hits.length === 1) return { product: hits[0] };
  if (hits.length > 1) return { error: `Banyak padanan: ${hits.map((p) => p.name).join(", ")}. Taip lagi. (Be more specific.)` };
  return undefined;
}

// An amount typed for a product ("1L", "500 ml", "20"), converted into the product's unit.
function amountFor(product: Product | undefined, t: string, max = 1_000_000): Parsed {
  const unit = product?.unit || "";
  const a = parseAmount(t);
  if (!a) return { error: `Taip jumlah, contoh: 20${unit ? ` ${unit}` : ""} (amount)` };
  const qty = a.unit ? convertQty(a.qty, a.unit, unit) : a.qty;
  if (qty === undefined) return { error: `${product?.name ?? "Produk"} diukur dalam ${unit}. Taip dalam ${unit}. (Use ${unit}.)` };
  return qty <= max ? { value: round(qty) } : { error: "Nombor terlalu besar. (Too big.)" };
}

// "10am", "10.30am", "2pm", "14:30", "1430" → "HH:MM".
export function parseTime(t: string): string | undefined {
  const m = t.trim().toLowerCase().match(/^(\d{1,2})(?:[:.]?(\d{2}))?\s*(am|pm|pagi|tengahari|petang|ptg|malam)?$/);
  if (!m) return undefined;
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  const pm = m[3] === "pm" || m[3] === "petang" || m[3] === "ptg" || m[3] === "malam" || (m[3] === "tengahari" && h < 12);
  if (pm && h < 12) h += 12;
  if ((m[3] === "am" || m[3] === "pagi") && h === 12) h = 0;
  if (h > 23 || min > 59) return undefined;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

// ── Shared steps ───────────────────────────────────────────────────────────

const whenStep: Step = {
  key: "daysAgo",
  ask: () => ({
    text: "📅 Bila? (When?)",
    options: [
      { label: "Hari ini (today)", value: "0" },
      { label: "Semalam (yesterday)", value: "1" },
    ],
  }),
  parse: (t) => {
    const s = t.trim().toLowerCase();
    if (/^(hari ini|today|tadi|0)$/.test(s)) return { value: 0 };
    if (/^(semalam|yesterday)$/.test(s)) return { value: 1 };
    const n = Number(s.match(/^(\d{1,3})\s*(hari|d|day|days)?(\s*lepas)?$/)?.[1]);
    return Number.isInteger(n) && n <= 365 ? { value: n } : { error: "Pilih butang atau taip contoh: 3 hari (3 days ago)" };
  },
};

const dayOf = (fc: FlowCtx) => addDays(fc.today, -((fc.draft.daysAgo as number) ?? 0));
const whenLabel = (fc: FlowCtx) => {
  const ago = (fc.draft.daysAgo as number) ?? 0;
  return `${formatShort(dayOf(fc))} (${ago === 0 ? "hari ini" : ago === 1 ? "semalam" : `${ago} hari lepas`})`;
};
// Today: the time now. An earlier day: 8 am (the exact time isn't known).
const occurredAt = (fc: FlowCtx) => atTime(dayOf(fc), (fc.draft.daysAgo as number) ? "08:00" : fc.nowTime);

// ── 📦 Main Supplies ───────────────────────────────────────────────────────

const CATEGORY_ICON: Record<Category, string> = { racun: "🐛", foliar: "🍃", baja_tambahan: "➕", baja_ab: "🅰️🅱️" };
const categoryOf = (fc: FlowCtx) => fc.draft.category as Category;
const supplyProduct = (fc: FlowCtx) => productById(fc, fc.draft.product);

const supply: Flow = {
  id: "supply",
  title: "📦 Main Supplies",
  steps: [
    {
      key: "category",
      ask: () => ({
        text: "📦 Beli apa? Pilih jenis. (What did you buy?)",
        options: CATEGORIES.map((c) => ({ label: `${CATEGORY_ICON[c]} ${CATEGORY_LABEL[c]}`, value: c })),
      }),
      parse: (t) => {
        const c = CATEGORIES.find((c) => c === t || CATEGORY_LABEL[c].toLowerCase().includes(t.trim().toLowerCase()));
        return c ? { value: c } : { error: "Pilih salah satu butang. (Pick a button.)" };
      },
    },
    {
      key: "product",
      auto: (fc) => {
        const ab = fc.catalog.products.filter((p) => p.category === "baja_ab");
        return categoryOf(fc) === "baja_ab" && ab.length === 1 ? { value: ab[0].id } : undefined;
      },
      ask: (fc) => {
        const pool = fc.catalog.products.filter((p) => p.category === categoryOf(fc));
        return {
          text: `🏷️ ${CATEGORY_LABEL[categoryOf(fc)]} apa? Pilih, atau taip nama produk baru.\n(Pick one, or type a new product name.)`,
          options: pool.slice(0, 10).map((p) => ({ label: p.name, value: p.id })),
        };
      },
      parse: (t, fc) => {
        const found = matchProduct(t, fc.catalog.products.filter((p) => p.category === categoryOf(fc)));
        if (found && "error" in found) return found;
        if (found) return { value: found.product.id };
        const name = t.trim().replace(/\s+/g, " ");
        if (name.length < 2 || name.length > 60) return { error: "Taip nama produk. (Type the product name.)" };
        return { value: `${NEW}${name}` };
      },
      apply: (fc, value) => {
        const v = value as string;
        if (!v.startsWith(NEW)) {
          fc.draft.product = v;
          return;
        }
        const category = categoryOf(fc);
        const product: Product = { id: randomUUID(), name: v.slice(NEW.length), category, unit: category === "baja_ab" ? "set" : "" };
        fc.draft.newProducts = [...newProducts(fc.draft), product];
        fc.draft.product = product.id;
      },
    },
    {
      key: "unit",
      skip: (fc) => Boolean(supplyProduct(fc)?.unit),
      ask: (fc) => ({ text: `📐 ${supplyProduct(fc)?.name} diukur dalam apa? (Measured in?)`, options: UNITS.map((u) => ({ label: u, value: u })) }),
      parse: (t) => {
        const u = UNITS.find((u) => u.toLowerCase() === t.trim().toLowerCase());
        return u ? { value: u } : { error: "Pilih butang. (Pick a button.)" };
      },
      apply: (fc, value) => {
        fc.draft.unit = value;
        fc.draft.newProducts = newProducts(fc.draft).map((p) => (p.id === fc.draft.product ? { ...p, unit: value as string } : p));
      },
    },
    {
      key: "quantity",
      ask: (fc) => {
        const p = supplyProduct(fc)!;
        return p.category === "baja_ab"
          ? { text: `🔢 Berapa set? (1 set = A ${AB_SET_KG} kg + B ${AB_SET_KG} kg)`, options: [1, 5, 10, 25].map((n) => ({ label: `${n} set`, value: String(n) })) }
          : { text: `🔢 Berapa beli? Contoh: 1 L, 500 ml, 2 kg (How much? in ${p.unit})` };
      },
      parse: (t, fc) => amountFor(supplyProduct(fc), t),
    },
    whenStep,
  ],
  summary: (fc) => {
    const p = supplyProduct(fc)!;
    const qty = fc.draft.quantity as number;
    const isNew = newProducts(fc.draft).some((x) => x.id === p.id);
    return lines(
      "📦 MAIN SUPPLIES — semak dulu: (check first)",
      `📅 ${whenLabel(fc)}`,
      `🏷️ ${CATEGORY_LABEL[p.category]}`,
      `📦 ${p.name} +${friendlyQty(qty, p.unit)}${isNew ? " 🆕" : ""}`,
      p.category === "baja_ab" && `   = A ${formatQty(qty * AB_SET_KG, "kg")} + B ${formatQty(qty * AB_SET_KG, "kg")}`,
    );
  },
  build: (fc) => {
    const p = supplyProduct(fc)!;
    return {
      kind: "supply",
      products: newProducts(fc.draft),
      purchases: [{ id: randomUUID(), productId: p.id, quantity: fc.draft.quantity as number, unit: p.unit, occurredAt: occurredAt(fc), groupId: randomUUID() }],
    };
  },
};

// ── 🪣 Stock AB ─────────────────────────────────────────────────────────────
// The bot sends a filled-in form (last mix's numbers). He copies it, changes
// what's different and sends it back. Anything missing is then asked one by one.

type Tank = "A" | "B";
// A Baja Tambahan line as typed, until it is matched to a product and has an amount.
type Extra = { tank: Tank; name: string; productId?: string; qty?: number; typedQty?: number; typedUnit?: string };
export type StockForm = { aKg?: number; aWaterL?: number; bKg?: number; bWaterL?: number; extras: Extra[]; daysAgo?: number; header: boolean; tanks: Tank[] };

const lastStock = (fc: FlowCtx) => {
  const a = fc.catalog.activities.find((a) => a.type === "stock_ab");
  return a?.type === "stock_ab" ? a.stockAb : undefined;
};
const tambahan = (fc: FlowCtx) => fc.catalog.products.filter((p) => p.category === "baja_tambahan");
const pending = (fc: FlowCtx) => (fc.draft.pending as Extra[] | undefined) ?? [];
const NONE = /^(tiada|tak ada|takde|tak|none|no|nil|-+|x|0)$/i;
const DROP = "__drop";

const num = (s: string) => Number(s.replace(",", "."));

// "14kg + 140 litres", "14 kg 140L", "14" → kg and water.
function tankValues(v: string) {
  const kg = v.match(/(\d+(?:[.,]\d+)?)\s*(?:kg|kilo)/i);
  const water = v.match(/(\d+(?:[.,]\d+)?)\s*(?:l|ltr|liter|litre|liters|litres)\b/i);
  const bare = v.replace(kg?.[0] ?? "", "").replace(water?.[0] ?? "", "").match(/\d+(?:[.,]\d+)?/);
  const kgN = kg ? num(kg[1]) : bare ? num(bare[0]) : undefined;
  const waterN = water ? num(water[1]) : undefined;
  return {
    kg: kgN !== undefined && kgN > 0 && kgN <= 1000 ? kgN : undefined,
    water: waterN !== undefined && waterN > 0 && waterN <= 100_000 ? waterN : undefined,
  };
}

// "Calcium 2 kg, Magnesium 500g" → names with typed amounts.
function extraItems(v: string, tank: Tank): Extra[] {
  if (NONE.test(v.trim())) return [];
  return v
    .split(/[,;+]|\s+dan\s+/i)
    .map((x) => x.trim())
    .filter(Boolean)
    .map((piece) => {
      const m = piece.match(/^(.*?\D)\s*(\d+(?:[.,]\d+)?)\s*([a-zA-Z]*)\.?$/);
      const a = m ? parseAmount(`${m[2]} ${m[3]}`) : undefined;
      return a && m![1].trim() ? { tank, name: m![1].trim(), typedQty: a.qty, typedUnit: a.unit } : { tank, name: piece };
    })
    .filter((x) => !NONE.test(x.name));
}

// Reads the form. Undefined when the text isn't a Stock AB form at all.
export function parseStockForm(text: string): StockForm | undefined {
  const form: StockForm = { extras: [], header: false, tanks: [] };
  for (const raw of text.split("\n")) {
    const line = raw.replace(/^[^\p{L}\p{N}]+/u, "").trim();
    if (!line) continue;
    if (/^sto(c)?k\s*ab\b/i.test(line)) {
      form.header = true;
      continue;
    }
    const extra = line.match(/^(?:baja\s*)?(?:(a|b)\s*tambahan|tambahan(?:\s*(a|b))?)\b\s*[:=\-]?\s*(.*)$/i);
    if (extra) {
      const tank = (extra[1] ?? extra[2] ?? "A").toUpperCase() as Tank;
      form.extras.push(...extraItems(extra[3], tank));
      continue;
    }
    const main = line.match(/^(?:baja\s*|tangki\s*|tank\s*)?(a|b)\s*[:=\-]\s*(.*)$/i);
    if (main) {
      const tank = main[1].toUpperCase() as Tank;
      const { kg, water } = tankValues(main[2]);
      form.tanks.push(tank);
      if (tank === "A") [form.aKg, form.aWaterL] = [kg, water];
      else [form.bKg, form.bWaterL] = [kg, water];
      continue;
    }
    const when = line.match(/^(?:bila|tarikh)\s*[:=\-]?\s*(.*)$/i);
    if (when) {
      const parsed = whenStep.parse!(when[1], undefined as never);
      if ("value" in parsed) form.daysAgo = parsed.value as number;
    }
  }
  return form.tanks.length ? form : undefined;
}

// A pasted form (without pressing the button first) is recognised by its header or both tank lines.
export const looksLikeStockForm = (text: string) => {
  const f = parseStockForm(text);
  return Boolean(f && (f.header || (f.tanks.includes("A") && f.tanks.includes("B"))));
};

const itemLine = (fc: FlowCtx, items: Item[]) => (items.length ? items.map((x) => itemText(x, fc.catalog.products)).join(", ") : "tiada");

function formTemplate(fc: FlowCtx) {
  const last = lastStock(fc);
  const aKg = last?.aKg ?? AB_SET_KG;
  const bKg = last?.bKg ?? AB_SET_KG;
  const aW = last?.waterL ?? STOCK_TANK_L;
  const bW = last?.bWaterL ?? STOCK_TANK_L;
  return lines(
    "Stock AB",
    `A: ${formatQty(aKg, "kg")} + ${formatQty(aW, "L")}`,
    `A tambahan: ${itemLine(fc, last?.extras ?? [])}`,
    `B: ${formatQty(bKg, "kg")} + ${formatQty(bW, "L")}`,
    `B tambahan: ${itemLine(fc, last?.extrasB ?? [])}`,
  );
}

// Matches the typed names to Main Supplies and turns amounts into each product's unit.
function resolve(fc: FlowCtx, x: Extra): Extra {
  const out = { ...x };
  if (!out.productId) {
    const found = matchProduct(x.name, tambahan(fc));
    if (found && "product" in found) out.productId = found.product.id;
  }
  const p = productById(fc, out.productId);
  if (p && out.qty === undefined && out.typedQty !== undefined) {
    const q = out.typedUnit ? convertQty(out.typedQty, out.typedUnit, p.unit) : out.typedQty;
    if (q !== undefined) out.qty = round(q);
  }
  return out;
}
const firstIssue = (fc: FlowCtx) => pending(fc).findIndex((x) => !x.productId || x.qty === undefined);
const tankItems = (fc: FlowCtx, tank: Tank): Item[] =>
  pending(fc)
    .filter((x) => x.tank === tank && x.productId && x.qty !== undefined)
    .map((x) => ({ productId: x.productId!, quantity: x.qty!, unit: productById(fc, x.productId)!.unit }));

const stockAb: Flow = {
  id: "stock_ab",
  title: "🪣 Stock AB",
  steps: [
    {
      key: "ab",
      auto: (fc) => {
        const ab = fc.catalog.products.filter((p) => p.category === "baja_ab");
        return ab.length <= 1 ? { value: ab[0]?.id } : undefined;
      },
      ask: (fc) => ({
        text: "🅰️🅱️ Baja AB yang mana? (Which Baja AB?)",
        options: fc.catalog.products.filter((p) => p.category === "baja_ab").map((p) => ({ label: p.name, value: p.id })),
      }),
      parse: (t, fc) => {
        const found = matchProduct(t, fc.catalog.products.filter((p) => p.category === "baja_ab"));
        return found && "product" in found ? { value: found.product.id } : (found ?? { error: "Pilih butang. (Pick a button.)" });
      },
    },
    {
      key: "form",
      // A typed sentence the AI already read skips the form.
      skip: (fc) => fc.draft.aKg !== undefined && fc.draft.bKg !== undefined,
      ask: (fc) => ({
        text: lines(
          "📝 Tekan borang di bawah untuk salin, tukar nombor yang lain, kemudian hantar.",
          "(Tap the form to copy it, change what's different, send it back.)",
          "",
          "Baja Tambahan: tulis nama + berapa, contoh: Calcium 2 kg. Tiada = tiada.",
        ),
        form: formTemplate(fc),
      }),
      parse: (t) => {
        const form = parseStockForm(t);
        return form ? { value: form } : { error: "Salin borang di atas, isi dan hantar. (Copy the form above, fill it in, send it.)" };
      },
      apply: (fc, value) => {
        const f = value as StockForm;
        const set = (key: string, v: unknown) => v !== undefined && (fc.draft[key] = v);
        set("aKg", f.aKg);
        set("waterL", f.aWaterL);
        set("bKg", f.bKg);
        set("bWaterL", f.bWaterL);
        fc.draft.daysAgo = f.daysAgo ?? 0;
        fc.draft.pending = f.extras.map((x) => resolve(fc, x));
        fc.draft.form = true;
      },
    },
    // Only asked when the form left something out.
    { key: "aKg", ask: () => ({ text: "🅰️ Baja A berapa kg? (kg of A)" }), parse: number(1000, "14") },
    {
      key: "waterL",
      ask: () => ({ text: "💧 Air tangki A berapa liter? (Water in tank A)", options: [{ label: `${STOCK_TANK_L} L`, value: String(STOCK_TANK_L) }] }),
      parse: number(100_000, "140"),
    },
    {
      key: "bKg",
      ask: (fc) => ({ text: "🅱️ Baja B berapa kg? (kg of B)", options: [{ label: `Sama dengan A (${formatQty(fc.draft.aKg as number, "kg")})`, value: String(fc.draft.aKg) }] }),
      parse: number(1000, "14"),
    },
    {
      key: "bWaterL",
      ask: (fc) => ({
        text: "💧 Air tangki B berapa liter? (Water in tank B)",
        options: [{ label: `Sama dengan A (${formatQty(fc.draft.waterL as number, "L")})`, value: String(fc.draft.waterL) }],
      }),
      parse: number(100_000, "140"),
    },
    {
      // One question per Baja Tambahan that isn't in Main Supplies yet or has no amount.
      key: "fix",
      skip: (fc) => firstIssue(fc) < 0,
      ask: (fc) => {
        const x = pending(fc)[firstIssue(fc)];
        if (x.productId) {
          const p = productById(fc, x.productId)!;
          return { text: `📏 ${p.name} (tangki ${x.tank}) berapa? Contoh: 2 ${p.unit || "kg"} (Amount)` };
        }
        const hits = tambahan(fc).filter((p) => p.name.toLowerCase().includes(x.name.toLowerCase()) || x.name.toLowerCase().includes(p.name.toLowerCase()));
        return {
          text: hits.length
            ? `➕ "${x.name}" (tangki ${x.tank}) — yang mana satu? (Which one?)`
            : `🆕 "${x.name}" (tangki ${x.tank}) belum ada dalam Main Supplies. Tambah sebagai Baja Tambahan?\n(Not in Main Supplies yet. Add it?)`,
          options: [
            ...hits.slice(0, 6).map((p) => ({ label: p.name, value: p.id })),
            { label: `🆕 Tambah "${x.name}"`, value: ADD },
            { label: "❌ Buang (remove)", value: DROP },
          ],
        };
      },
      parse: (t, fc) => {
        const x = pending(fc)[firstIssue(fc)];
        if (x.productId) return amountFor(productById(fc, x.productId), t);
        if (t === ADD || t === DROP) return { value: t };
        const found = matchProduct(t, tambahan(fc));
        if (found) return "product" in found ? { value: found.product.id } : found;
        return { error: "Pilih butang. (Pick a button.)" };
      },
      apply: (fc, value) => {
        const list = [...pending(fc)];
        const i = firstIssue(fc);
        const x = list[i];
        if (x.productId) list[i] = { ...x, qty: value as number };
        else if (value === DROP) list.splice(i, 1);
        else {
          let id = value as string;
          if (value === ADD) {
            const unit = x.typedUnit === "kg" || x.typedUnit === "g" || x.typedUnit === "L" || x.typedUnit === "ml" ? x.typedUnit : "kg";
            const product: Product = { id: randomUUID(), name: x.name, category: "baja_tambahan", unit };
            fc.draft.newProducts = [...newProducts(fc.draft), product];
            id = product.id;
          }
          list[i] = { ...x, productId: id };
        }
        fc.draft.pending = list;
        // New products are only in the catalog once the draft has them, so resolve amounts afterwards.
        const now = makeCtx(fc.draft, fc.catalog);
        fc.draft.pending = list.map((y) => resolve(now, y));
      },
      after: (fc) => (firstIssue(makeCtx(fc.draft, fc.catalog)) >= 0 ? { goto: "fix", clear: [] } : undefined),
    },
    whenStep,
  ],
  summary: (fc) => {
    const d = fc.draft as { aKg: number; bKg: number; waterL: number; bWaterL: number };
    const ab = productById(fc, fc.draft.ab);
    const added = newProducts(fc.draft).map((p) => p.id);
    const extra = (tank: Tank) => tankItems(fc, tank).map((x) => `     + ${itemText(x, fc.catalog.products)}${added.includes(x.productId) ? " 🆕" : ""}`);
    return lines(
      "🪣 STOCK AB — semak dulu: (check first)",
      `📅 ${whenLabel(fc)}`,
      `🅰️ A ${formatQty(d.aKg, "kg")} + ${formatQty(d.waterL, "L")} air`,
      ...extra("A"),
      `🅱️ B ${formatQty(d.bKg, "kg")} + ${formatQty(d.bWaterL, "L")} air`,
      ...extra("B"),
      ab && `📦 Dari stok: ${ab.name}`,
    );
  },
  build: (fc) => {
    const d = fc.draft as { aKg: number; bKg: number; waterL: number; bWaterL: number; ab?: string };
    const used = pending(fc).map((x) => x.productId);
    return {
      kind: "activity",
      products: newProducts(fc.draft).filter((p) => used.includes(p.id)),
      activity: {
        id: randomUUID(),
        type: "stock_ab",
        occurredAt: occurredAt(fc),
        photos: [],
        stockAb: { productId: d.ab, aKg: d.aKg, bKg: d.bKg, waterL: d.waterL, bWaterL: d.bWaterL, extras: tankItems(fc, "A"), extrasB: tankItems(fc, "B") },
      },
    };
  },
};

// ── 💧 Daily drip ──────────────────────────────────────────────────────────
// One form, like Stock AB: he copies it, fills in the numbers and sends it back.
// A blank line means "not measured".

type DripField = "time" | "ec" | "ph" | "minutes" | "litres" | "notes";
export type DripForm = { time?: string; ec?: number; ph?: number; minutes?: number; litres?: number; notes?: string };

const DRIP_LABELS: [DripField, RegExp][] = [
  ["time", /^(time|masa|pukul|jam)$/i],
  ["ec", /^ec$/i],
  ["ph", /^ph$/i],
  ["minutes", /^(how\s*many\s*min(ute)?s?|berapa\s*minit|min(ute)?s?|minit)$/i],
  ["litres", /^(litres?|liters?|ltr|l|berapa\s*liter)$/i],
  ["notes", /^(remarks?|catatan|nota|notes?)$/i],
];
const firstNumber = (v: string) => {
  const m = v.match(/\d+(?:[.,]\d+)?/);
  return m ? num(m[0]) : undefined;
};

// Reads the form. Undefined when the text isn't a drip form at all.
export function parseDripForm(text: string): { form: DripForm } | { error: string } | undefined {
  const form: DripForm = {};
  const errors: string[] = [];
  const seen: DripField[] = [];
  let header = false;
  let field: DripField | undefined;
  for (const raw of text.split("\n")) {
    const line = raw.replace(/^[^\p{L}\p{N}]+/u, "").trim();
    if (!line) continue;
    if (/^(daily\s*drips?|titisan(\s*harian)?)\b/i.test(line)) {
      header = true;
      continue;
    }
    const m = line.match(/^([^:=]+?)\s*[:=]\s*(.*)$/);
    field = m ? DRIP_LABELS.find(([, re]) => re.test(m[1].trim()))?.[0] : undefined;
    // Extra lines after "Remark:" belong to the remark.
    if (!field) {
      if (seen.at(-1) === "notes") form.notes = [form.notes, line].filter(Boolean).join("\n");
      continue;
    }
    seen.push(field);
    const v = m![2].trim();
    if (!v || (field !== "notes" && /^-+$/.test(v))) continue;
    if (field === "notes") {
      if (!NONE.test(v)) form.notes = v.slice(0, 1000);
    } else if (field === "time") {
      const t = parseTime(v.replace(/\s+/g, ""));
      if (t) form.time = t;
      else errors.push(`Time "${v}": contoh 10am atau 14:30`);
    } else {
      const max = { ec: 20, ph: 14, minutes: 1440, litres: 1_000_000 }[field];
      const n = firstNumber(v);
      if (n !== undefined && n > 0 && n <= max) form[field] = n;
      else errors.push(`${field === "ec" ? "EC" : field === "ph" ? "PH" : field === "minutes" ? "How many minutes" : "Litre"} "${v}": taip nombor`);
    }
  }
  const drip = seen.some((f) => f === "time" || f === "minutes" || f === "litres" || f === "notes");
  if (!header && !(seen.length >= 2 && drip)) return undefined;
  if (errors.length) return { error: `⚠️ Tak faham: (Couldn't read)\n${errors.map((e) => `• ${e}`).join("\n")}\n\nBetulkan dan hantar semula. (Fix and send again.)` };
  if (form.ec === undefined && form.ph === undefined && form.minutes === undefined && form.litres === undefined)
    return { error: "Isi sekurang-kurangnya satu: EC, PH, minit atau liter. (Fill in at least one.)" };
  return { form };
}

export const looksLikeDripForm = (text: string) => parseDripForm(text) !== undefined;

const dripTemplate = (fc: FlowCtx) => lines("Daily drips", `Time: ${fc.nowTime}`, "EC: ", "PH: ", "How many minutes: ", "Litre: ", "Remark: ");

const drip: Flow = {
  id: "drip",
  title: "💧 Titisan harian (Daily drip)",
  steps: [
    {
      key: "form",
      ask: (fc) => ({
        text: lines(
          "📝 Tekan borang di bawah untuk salin, isi, kemudian hantar.",
          "(Tap the form to copy it, fill it in, send it back.)",
          "",
          "Yang tak diukur, biar kosong. (Leave blank what you didn't measure.)",
        ),
        form: dripTemplate(fc),
      }),
      parse: (t) => {
        const r = parseDripForm(t);
        if (!r) return { error: "Salin borang di atas, isi dan hantar. (Copy the form above, fill it in, send it.)" };
        return "error" in r ? r : { value: r.form };
      },
      apply: (fc, value) => {
        const f = value as DripForm;
        Object.assign(fc.draft, f, { time: f.time ?? fc.nowTime, form: true });
      },
    },
  ],
  summary: (fc) => {
    const d = fc.draft as DripForm & { time: string };
    return lines(
      "💧 TITISAN HARIAN — semak dulu: (check first)",
      `📅 ${formatShort(fc.today)}, ${d.time}`,
      `⚡ EC ${d.ec ?? "-"}   🧪 pH ${d.ph ?? "-"}`,
      `⏱️ ${d.minutes !== undefined ? formatQty(d.minutes, "minit") : "-"}   💧 ${d.litres !== undefined ? formatQty(d.litres, "L") : "-"}`,
      d.notes && `📝 ${d.notes}`,
    );
  },
  build: (fc) => {
    const d = fc.draft as DripForm & { time: string };
    return {
      kind: "reading",
      reading: { id: randomUUID(), kind: "drip", occurredAt: atTime(fc.today, d.time), litres: d.litres, minutes: d.minutes, ec: d.ec, ph: d.ph, notes: d.notes },
    };
  },
};

// ── 🌱 Polybag (morning / evening) ────────────────────────────────────────
// Pagi / petang, how many polybags (1–5), then one form line per polybag.

export type PolybagForm = { period?: Period; samples: Sample[]; notes?: string };

// If he logs the morning reading in the afternoon, it is put at 8 am (5 pm for evening).
const polybagTime = (fc: FlowCtx, period: Period) =>
  periodOfTime(fc.nowTime) === period ? atTime(fc.today, fc.nowTime) : atTime(fc.today, period === "morning" ? "08:00" : "17:00");

const periodWord = (v: string): Period | undefined =>
  /^(pagi|morning|am)$/i.test(v.trim()) ? "morning" : /^(petang|ptg|evening|pm|malam)$/i.test(v.trim()) ? "evening" : undefined;

// Reads the form. Undefined when the text isn't a polybag form at all.
export function parsePolybagForm(text: string): { form: PolybagForm } | { error: string } | undefined {
  const form: PolybagForm = { samples: [] };
  const errors: string[] = [];
  let header = false;
  let bagLines = 0;
  let inRemark = false;
  for (const raw of text.split("\n")) {
    const line = raw.replace(/^[^\p{L}\p{N}]+/u, "").trim();
    if (!line) continue;
    if (/^polybag\s*reading\b/i.test(line)) {
      header = true;
      continue;
    }
    const bag = line.match(/^(?:polybag|pb|bag)\s*(\d+)\b/i);
    if (bag) {
      inRemark = false;
      bagLines++;
      // EC is what sits between "EC:" and "PH:"; PH is the rest of the line.
      const clean = (v = "") => v.trim().replace(/^[,;/|-]+|[,;/|-]+$/g, "").trim();
      const ec = clean(line.match(/\bec\s*[:=]?(.*?)(?=\bph\b|$)/i)?.[1]);
      const ph = clean(line.match(/\bph\s*[:=]?(.*)$/i)?.[1]);
      const sample: Sample = {};
      for (const [key, v, max] of [["ec", ec, 20], ["ph", ph, 14]] as const) {
        if (!v || /^-+$/.test(v)) continue;
        const m = v.match(/^(\d+(?:[.,]\d+)?)\s*[a-z/]*$/i); // "2.4" or "2.4 mS"
        const n = m ? num(m[1]) : NaN;
        if (Number.isFinite(n) && n > 0 && n <= max) sample[key] = n;
        else errors.push(`Polybag ${bag[1]} ${key === "ec" ? "EC" : "PH"} "${v}": taip nombor`);
      }
      if (sample.ec !== undefined || sample.ph !== undefined) form.samples.push(sample);
      continue;
    }
    const m = line.match(/^([^:=]+?)\s*[:=]\s*(.*)$/);
    const label = m?.[1].trim().toLowerCase();
    if (m && /^(time|masa|waktu)$/.test(label!)) {
      inRemark = false;
      const p = periodWord(m[2]);
      if (p) form.period = p;
      else if (m[2].trim() && !/pagi\s*\/\s*petang/i.test(m[2])) errors.push(`Time "${m[2].trim()}": tulis Pagi atau Petang`);
    } else if (m && /^(remarks?|catatan|nota|notes?)$/.test(label!)) {
      inRemark = true;
      if (m[2].trim() && !NONE.test(m[2].trim())) form.notes = m[2].trim().slice(0, 1000);
    } else if (inRemark) form.notes = [form.notes, line].filter(Boolean).join("\n").slice(0, 1000);
  }
  if (!header && bagLines === 0) return undefined;
  if (errors.length) return { error: `⚠️ Tak faham: (Couldn't read)\n${errors.map((e) => `• ${e}`).join("\n")}\n\nBetulkan dan hantar semula. (Fix and send again.)` };
  if (form.samples.length === 0) return { error: "Isi EC atau PH sekurang-kurangnya satu polybag. (Fill in at least one polybag.)" };
  if (form.samples.length > 10) return { error: "Maksimum 10 polybag. (10 at most.)" };
  return { form };
}

export const looksLikePolybagForm = (text: string) => parsePolybagForm(text) !== undefined;

const polybagTemplate = (fc: FlowCtx) => {
  const n = (fc.draft.count as number) ?? 1;
  return lines(
    "Polybag Reading",
    `Time: ${PERIOD_MALAY[fc.draft.period as Period]}`,
    ...Array.from({ length: n }, (_, i) => `Polybag ${i + 1} - EC:  PH: `),
    "Remark: ",
  );
};
const samplesOf = (fc: FlowCtx) => (fc.draft.samples as Sample[] | undefined) ?? [];

const polybag: Flow = {
  id: "polybag",
  title: "🌱 Polybag (pagi / petang)",
  steps: [
    {
      key: "period",
      ask: (fc) => {
        const order: Period[] = periodOfTime(fc.nowTime) === "morning" ? ["morning", "evening"] : ["evening", "morning"];
        return { text: "🌱 Bacaan pagi atau petang? (Morning or evening?)", options: order.map((p) => ({ label: `${p === "morning" ? "🌅" : "🌇"} ${PERIOD_MALAY[p]}`, value: p })) };
      },
      parse: (t) => {
        const p = periodWord(t);
        return p ? { value: p } : { error: "Pilih Pagi atau Petang. (Pick a button.)" };
      },
    },
    {
      key: "count",
      ask: () => ({
        text: "🔢 Berapa polybag diukur? (How many polybags?)",
        options: Array.from({ length: MAX_BAGS }, (_, i) => ({ label: String(i + 1), value: String(i + 1) })),
      }),
      parse: (t) => {
        const n = Number(t.trim());
        return Number.isInteger(n) && n >= 1 && n <= MAX_BAGS ? { value: n } : { error: `Pilih 1 hingga ${MAX_BAGS}. (Pick a button.)` };
      },
    },
    {
      key: "form",
      ask: (fc) => ({
        text: lines(
          "📝 Tekan borang di bawah untuk salin, isi EC dan PH, kemudian hantar.",
          "(Tap the form to copy it, fill in EC and PH, send it back.)",
        ),
        form: polybagTemplate(fc),
      }),
      parse: (t) => {
        const r = parsePolybagForm(t);
        if (!r) return { error: "Salin borang di atas, isi dan hantar. (Copy the form above, fill it in, send it.)" };
        return "error" in r ? r : { value: r.form };
      },
      apply: (fc, value) => {
        const f = value as PolybagForm;
        if (f.period) fc.draft.period = f.period;
        fc.draft.samples = f.samples;
        if (f.notes) fc.draft.notes = f.notes;
        fc.draft.form = true;
      },
    },
  ],
  summary: (fc) => {
    const d = fc.draft as { period: Period; notes?: string };
    const samples = samplesOf(fc);
    return lines(
      "🌱 POLYBAG — semak dulu: (check first)",
      `📅 ${formatShort(fc.today)}, ${PERIOD_MALAY[d.period].toLowerCase()}`,
      ...samples.map((s, i) => `${i + 1}. ${sampleText(s)}`),
      samples.length > 1 && `📊 Purata (average): ${sampleText({ ec: average(samples.map((s) => s.ec)), ph: average(samples.map((s) => s.ph)) })}`,
      d.notes && `📝 ${d.notes}`,
    );
  },
  build: (fc) => {
    const d = fc.draft as { period: Period; notes?: string };
    const samples = samplesOf(fc);
    return {
      kind: "reading",
      reading: {
        id: randomUUID(),
        kind: "polybag",
        occurredAt: polybagTime(fc, d.period),
        period: d.period,
        ec: average(samples.map((s) => s.ec)),
        ph: average(samples.map((s) => s.ph)),
        samples,
        notes: d.notes,
      },
    };
  },
};

// ── 🧪 Racun + Foliar ─────────────────────────────────────────────────────
// Tick every product used today, then one form: an amount per product, the water
// they were mixed in (one tank), how many polybags were sprayed, and a remark.

export type SprayForm = { items: Item[]; waterL?: number; polybags?: number; notes?: string };

const sprayItems = (fc: FlowCtx) => (fc.draft.items as Item[] | undefined) ?? [];
const sprayPool = (fc: FlowCtx) => fc.catalog.products.filter((p) => p.category === "racun" || p.category === "foliar");
const lastSpray = (fc: FlowCtx) => {
  const a = fc.catalog.activities.find((a) => a.type === "spray");
  return a?.type === "spray" ? a.spray : undefined;
};
const picked = (fc: FlowCtx) => (fc.draft.picked as string[] | undefined) ?? [];

// Most recently used first, so his usual products are at the top.
function rankedPool(fc: FlowCtx) {
  const used = fc.catalog.activities.flatMap((a) => (a.type === "spray" ? a.spray.items.map((x) => x.productId) : []));
  const rank = (p: Product) => (used.includes(p.id) ? used.indexOf(p.id) : 9999);
  const cat = (p: Product) => (p.category === "racun" ? 0 : 1);
  return sprayPool(fc).sort((a, z) => rank(a) - rank(z) || cat(a) - cat(z) || a.name.localeCompare(z.name));
}

// "50 ml", "ml 50", "50", "0.5 L / 200 L" → the amount (anything after "/" is ignored).
function amountText(v: string) {
  const first = v.split("/")[0];
  const n = first.match(/\d+(?:[.,]\d+)?/)?.[0];
  if (!n) return undefined;
  const unit = first.replace(n, "").match(/\b(ml|l|liter|litre|g|gm|gram|kg)\b/i)?.[1] ?? "";
  return `${n} ${unit}`.trim();
}

// Reads the form. Undefined when the text isn't a Racun + Foliar form at all.
export function parseSprayForm(text: string, pool: Product[]): { form: SprayForm } | { error: string } | undefined {
  const form: SprayForm = { items: [] };
  const errors: string[] = [];
  let header = false;
  let productLines = 0;
  let inRemark = false;
  for (const raw of text.split("\n")) {
    const line = raw.replace(/^[^\p{L}\p{N}]+/u, "").trim();
    if (!line) continue;
    if (/^racun\s*(\+|&|dan)?\s*foliar\b/i.test(line)) {
      header = true;
      continue;
    }
    const m = line.match(/^([^:=]+?)\s*[:=]\s*(.*)$/);
    if (!m) {
      if (inRemark) form.notes = [form.notes, line].filter(Boolean).join("\n").slice(0, 1000);
      continue;
    }
    inRemark = false;
    const label = m[1].trim();
    const v = m[2].trim();
    if (/^(remarks?|catatan|nota|notes?)$/i.test(label)) {
      inRemark = true;
      if (v && !NONE.test(v)) form.notes = v.slice(0, 1000);
    } else if (/^(air|water|air\s*\(water\)|water\s*\(air\))$/i.test(label)) {
      const n = v.match(/\d+(?:[.,]\d+)?/)?.[0];
      if (!n) continue;
      if (num(n) > 0 && num(n) <= 100_000) form.waterL = num(n);
      else errors.push(`Air "${v}": taip liter, contoh 200`);
    } else if (/^(total\s*)?(poly\s*bags?|polybags?)$/i.test(label)) {
      const n = v.replace(/[,\s]/g, "").match(/^\d+$/)?.[0];
      if (!v) continue;
      if (n && Number(n) > 0 && Number(n) <= 1_000_000) form.polybags = Number(n);
      else errors.push(`Total poly bags "${v}": taip nombor`);
    } else {
      const found = matchProduct(label, pool);
      if (!found) {
        errors.push(`"${label}" tak jumpa dalam Main Supplies`);
        continue;
      }
      if ("error" in found) {
        errors.push(found.error);
        continue;
      }
      productLines++;
      const amount = amountText(v);
      if (!amount) {
        // Left blank (only the unit): not used today.
        if (v && !/^(ml|g|l|kg)?\s*(\/\s*l?)?$/i.test(v)) errors.push(`${found.product.name} "${v}": taip berapa ${found.product.unit}`);
        continue;
      }
      const r = amountFor(found.product, amount);
      if ("error" in r) errors.push(`${found.product.name}: ${r.error}`);
      else form.items.push({ productId: found.product.id, quantity: r.value as number, unit: found.product.unit });
    }
  }
  if (!header && productLines === 0) return undefined;
  if (errors.length) return { error: `⚠️ Tak faham: (Couldn't read)\n${errors.map((e) => `• ${e}`).join("\n")}\n\nBetulkan dan hantar semula. (Fix and send again.)` };
  if (form.items.length === 0) return { error: "Isi berapa ml / g sekurang-kurangnya satu produk. (Fill in at least one amount.)" };
  return { form };
}

export const looksLikeSprayForm = (text: string) => text.split("\n").some((l) => /^[^\p{L}\p{N}]*racun\s*(\+|&|dan)?\s*foliar\s*$/iu.test(l.trim()));

const sprayTemplate = (fc: FlowCtx) =>
  lines(
    "Racun + Foliar",
    ...picked(fc).map((id) => {
      const p = productById(fc, id)!;
      return `${p.name}: ${p.unit}`;
    }),
    "Air (water): L",
    `Total poly bags: ${lastSpray(fc)?.polybags ?? TOTAL_POLYBAGS}`,
    "Remark: ",
  );

const spray: Flow = {
  id: "spray",
  title: "🧪 Racun + Foliar",
  steps: [
    {
      key: "pick",
      multi: true,
      // A typed sentence the AI already read has its products.
      skip: (fc) => sprayItems(fc).length > 0,
      ask: (fc) => {
        const pool = rankedPool(fc);
        const on = picked(fc);
        if (pool.length === 0) return { text: "Belum ada racun / foliar. Tambah dulu di 📦 Main Supplies. (No products yet.)" };
        return {
          text: lines(
            "🧪 Tekan semua yang dipakai hari ini, kemudian Seterusnya.",
            "(Tick everything used today, then Next.)",
            on.length > 0 && `\nDipilih: ${on.map((id) => productById(fc, id)?.name).join(", ")}`,
          ),
          options: [
            ...pool.map((p) => ({ label: `${on.includes(p.id) ? "✅" : p.category === "foliar" ? "🍃" : "🐛"} ${p.name}`, value: p.id })),
            { label: "➡️ Seterusnya (next)", value: DONE, wide: true },
          ],
        };
      },
      // Typed names ("Confidor, Calboron") work as well as the buttons.
      parse: (t, fc) => {
        if (t === DONE) return picked(fc).length ? { value: picked(fc) } : { error: "Tekan sekurang-kurangnya satu produk dulu. (Tick at least one.)" };
        const ids: string[] = [];
        for (const name of t.split(/[,+\n]|\s+dan\s+/i).map((x) => x.trim()).filter(Boolean)) {
          const found = matchProduct(name, sprayPool(fc));
          if (!found) return { error: `"${name}" tak jumpa. Tekan butang, atau tambah dulu di 📦 Main Supplies. (Not found.)` };
          if ("error" in found) return found;
          ids.push(found.product.id);
        }
        return ids.length ? { value: unique([...picked(fc), ...ids]) } : { error: "Tekan butang. (Tick the products.)" };
      },
      apply: (fc, value) => {
        fc.draft.picked = value;
        fc.draft.pick = value;
      },
    },
    {
      key: "form",
      skip: (fc) => sprayItems(fc).length > 0,
      ask: (fc) => ({
        text: lines(
          "📝 Tekan borang di bawah untuk salin, isi berapa ml / g dan air, kemudian hantar.",
          "(Tap the form to copy it, fill in the amounts and water, send it back.)",
        ),
        form: sprayTemplate(fc),
      }),
      parse: (t, fc) => {
        const r = parseSprayForm(t, sprayPool(fc));
        if (!r) return { error: "Salin borang di atas, isi dan hantar. (Copy the form above, fill it in, send it.)" };
        return "error" in r ? r : { value: r.form };
      },
      apply: (fc, value) => {
        const f = value as SprayForm;
        Object.assign(fc.draft, { items: f.items, waterL: f.waterL, polybags: f.polybags, notes: f.notes, form: true });
        if (fc.draft.daysAgo === undefined) fc.draft.daysAgo = 0;
      },
    },
    whenStep,
  ],
  summary: (fc) => {
    const d = fc.draft as { waterL?: number; polybags?: number; target?: string; notes?: string };
    const safe = safeHarvestOn(dayOf(fc), sprayItems(fc), fc.catalog.products);
    const added = newProducts(fc.draft).map((p) => p.id);
    return lines(
      "🧪 RACUN + FOLIAR — semak dulu: (check first)",
      `📅 ${whenLabel(fc)}`,
      ...sprayItems(fc).map((x) => `• ${itemText(x, fc.catalog.products)}${added.includes(x.productId) ? " 🆕" : ""}`),
      d.waterL !== undefined && `💧 ${formatQty(d.waterL, "L")} air`,
      d.polybags !== undefined && `🌱 ${d.polybags.toLocaleString("en-MY")} polybag`,
      d.target && `🎯 ${d.target}`,
      d.notes && `📝 ${d.notes}`,
      safe > dayOf(fc) && `⏳ Boleh tuai selepas: ${formatShort(safe)}`,
    );
  },
  build: (fc) => {
    const d = fc.draft as { waterL?: number; polybags?: number; target?: string; notes?: string };
    return {
      kind: "activity",
      products: newProducts(fc.draft),
      activity: {
        id: randomUUID(),
        type: "spray",
        occurredAt: occurredAt(fc),
        photos: [],
        notes: d.notes,
        spray: {
          items: sprayItems(fc),
          waterL: d.waterL,
          polybags: d.polybags,
          target: d.target || undefined,
          safeHarvestOn: safeHarvestOn(dayOf(fc), sprayItems(fc), fc.catalog.products),
        },
      },
    };
  },
};

// ── ⚠️ Problem ────────────────────────────────────────────────────────────

export const photoIds = (draft: Draft) => (draft.photoIds as string[] | undefined) ?? [];

const problem: Flow = {
  id: "problem",
  title: "⚠️ Masalah (Problem)",
  steps: [
    {
      key: "photos",
      photo: true,
      ask: (fc) => {
        const n = photoIds(fc.draft).length;
        return n
          ? { text: `📷 Dapat ${n} gambar. Hantar lagi, atau tekan Seterusnya.\n(Got ${n} photo${n > 1 ? "s" : ""}.)`, options: [{ label: "➡️ Seterusnya (next)", value: DONE }] }
          : { text: "📷 Hantar gambar masalah. (Send a photo of the problem.)", options: [{ label: "⏭️ Tiada gambar (no photo)", value: DONE }] };
      },
      // Typing instead of sending a photo is taken as the description.
      parse: (t) => (t === DONE ? { value: DONE } : text(300)(t)),
      apply: (fc, value) => {
        if (value !== DONE) fc.draft.title = value;
        fc.draft.photos = DONE;
      },
    },
    { key: "title", ask: () => ({ text: "❓ Apa masalahnya? (What's the problem?)" }), parse: text(300) },
    {
      key: "solution",
      ask: () => ({ text: "💡 Apa penyelesaiannya? Apa yang dibuat atau patut buat.\n(The solution.)", options: [{ label: "⏭️ Belum tahu (not yet)", value: SKIP }] }),
      parse: (t) => (t === SKIP ? { value: "" } : text(2000)(t)),
    },
  ],
  summary: (fc) => {
    const d = fc.draft as { title: string; solution?: string };
    return lines(
      "⚠️ MASALAH — semak dulu: (check first)",
      `📅 ${formatShort(fc.today)}`,
      `📷 ${photoIds(fc.draft).length} gambar`,
      `❓ ${d.title}`,
      `💡 ${d.solution || "(belum ada)"}`,
    );
  },
  build: (fc) => {
    const d = fc.draft as { title: string; solution?: string };
    return {
      kind: "problem",
      problem: {
        id: randomUUID(),
        title: d.title,
        solution: d.solution || undefined,
        foundOn: fc.today,
        photos: photoIds(fc.draft).map((id) => ({ id, caption: "", url: `/photos/${id}` })),
      },
    };
  },
};

export const FLOWS: Record<FlowId, Flow> = { supply, stock_ab: stockAb, drip, polybag, spray, problem };

// ── Running a flow ────────────────────────────────────────────────────────

export type FlowState = { flow: FlowId; step: number; draft: Draft };

function store(step: Step, fc: FlowCtx, value: unknown) {
  if (step.apply) step.apply(fc, value);
  else fc.draft[step.key] = value;
}

// Moves past steps that are already answered, not needed, or answer themselves.
// Returns the next question, or undefined once everything is filled in.
export function nextQuestion(s: FlowState, catalog: Catalog): { text: string; options: Option[]; form?: string } | undefined {
  const flow = FLOWS[s.flow];
  const fc = makeCtx(s.draft, catalog);
  while (s.step < flow.steps.length) {
    const step = flow.steps[s.step];
    if (step.key in s.draft || step.skip?.(fc)) {
      s.step++;
      continue;
    }
    const auto = step.auto?.(fc);
    if (auto) {
      store(step, fc, auto.value);
      s.step++;
      continue;
    }
    const q = step.ask(fc);
    return { text: q.text, options: q.options ?? [], form: q.form };
  }
  return undefined;
}

// Stores the answer to the open question (a tapped button's value or typed text).
export function giveAnswer(s: FlowState, raw: string, catalog: Catalog): { error?: string } {
  const flow = FLOWS[s.flow];
  const step = flow.steps[s.step];
  if (!step) return { error: "Tekan ✅ Betul atau ❌ Batal di atas dulu. (Tap a button above.)" };
  const fc = makeCtx(s.draft, catalog);
  const result = step.parse ? step.parse(raw, fc) : { value: raw };
  if ("error" in result) return { error: result.error };
  store(step, fc, result.value);
  const jump = step.after?.(fc);
  if (jump) {
    for (const key of jump.clear) delete s.draft[key];
    s.step = flow.steps.findIndex((x) => x.key === jump.goto);
  } else s.step++;
  return {};
}

// Would the open question accept this text as its answer?
export function fitsOpenQuestion(s: FlowState, text: string, catalog: Catalog) {
  const step = FLOWS[s.flow].steps[s.step];
  if (!step) return false;
  return !step.parse || !("error" in step.parse(text, makeCtx(s.draft, catalog)));
}

// ── Filling a flow from a typed message (read by the AI) ──────────────────

export type AiItem = { name: string; category: "racun" | "foliar"; quantity?: number; unit?: string };

// Every value goes through the step's own parser, so a bad or invented value
// is dropped and the bot simply asks that question instead.
export function prefill(flow: Flow, fields: Record<string, unknown>, catalog: Catalog, items: AiItem[] = []): Draft {
  const draft: Draft = {};
  if (flow.id === "spray" && items.length) {
    const made: Product[] = [];
    const found: Item[] = [];
    for (const it of items) {
      const name = it.name.trim();
      if (!name || name.length > 60) continue;
      let product = [...catalog.products, ...made].find((p) => p.name.toLowerCase() === name.toLowerCase());
      if (product && product.category !== "racun" && product.category !== "foliar") continue;
      if (!product) {
        product = { id: randomUUID(), name, category: it.category, unit: it.unit ?? "ml" };
        made.push(product);
      }
      const qty = it.quantity && it.unit ? convertQty(it.quantity, it.unit, product.unit) : it.quantity;
      if (qty && qty > 0) found.push({ productId: product.id, quantity: round(qty), unit: product.unit });
    }
    if (made.length) draft.newProducts = made.filter((p) => found.some((x) => x.productId === p.id));
    if (found.length) draft.items = found;
    const water = Number(fields.waterL);
    if (water > 0 && water <= 100_000) draft.waterL = water;
    if (typeof fields.target === "string" && fields.target.trim()) draft.target = fields.target.trim().slice(0, 200);
  }
  for (const step of flow.steps) {
    const value = fields[step.key];
    if (value === undefined || value === null || value === "" || step.apply) continue;
    const parsed = step.parse ? step.parse(String(value), makeCtx(draft, catalog)) : { value };
    if (!("error" in parsed)) draft[step.key] = parsed.value;
  }
  return draft;
}
