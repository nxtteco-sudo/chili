import { randomUUID } from "node:crypto";
import { FARM_TZ, addDays, atTime, dayKey, formatShort } from "@/lib/dates";
import { itemText, safeHarvestOn } from "@/lib/describe";
import { formatQty } from "@/lib/format";
import { AB_SET_KG, CATEGORIES, CATEGORY_LABEL, PERIOD_MALAY, STOCK_TANK_L, UNITS, periodOfTime } from "@/lib/labels";
import { convertQty, friendlyQty, parseAmount } from "@/lib/units";
import type { Category, Item, Period, Product } from "@/lib/types";
import type { Catalog, Save } from "./store";

// Guided "one question at a time" flows for Main Supplies and the 5 Records.
// Each step shows a question with quick-pick buttons and also accepts typing.
// Wording is Malay first with English in brackets.

export type Draft = Record<string, unknown>;
export type FlowCtx = { draft: Draft; catalog: Catalog; today: string; nowTime: string };
export type Option = { label: string; value: string };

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
  ask: (fc: FlowCtx) => { text: string; options?: Option[] };
  // Turns a tapped button's value or typed text into the answer. Must not change the draft.
  parse?: (text: string, fc: FlowCtx) => Parsed;
  // Stores the answer (default: draft[key] = value).
  apply?: (fc: FlowCtx, value: unknown) => void;
  // Go back to an earlier step, e.g. "add another product".
  after?: (fc: FlowCtx) => { goto: string; clear: string[] } | undefined;
  // This step takes photos (Problem).
  photo?: boolean;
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
const optionalNumber = (max: number, example: string) => (t: string): Parsed => (t === SKIP ? { value: undefined } : number(max, example)(t));
const text = (max: number) => (t: string): Parsed =>
  t.trim().length === 0 ? { error: "Taip sesuatu. (Type something.)" } : t.trim().length <= max ? { value: t.trim() } : { error: "Terlalu panjang. (Too long.)" };

const chunk = <T,>(list: T[], size: number) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, i * size + size));
export const rows = (options: Option[], perRow = 2) => chunk(options, perRow);

const skipOption: Option = { label: "⏭️ Skip", value: SKIP };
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

const ecStep: Step = {
  key: "ec",
  ask: () => ({ text: "⚡ Bacaan EC? Taip nombor, contoh 1.8 (EC reading)", options: [skipOption] }),
  parse: optionalNumber(20, "1.8"),
};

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

const lastStock = (fc: FlowCtx) => fc.catalog.activities.find((a) => a.type === "stock_ab");
const extras = (fc: FlowCtx) => (fc.draft.extras as Item[] | undefined) ?? [];
const tambahan = (fc: FlowCtx) => fc.catalog.products.filter((p) => p.category === "baja_tambahan");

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
      key: "aKg",
      ask: (fc) => {
        const last = lastStock(fc);
        return {
          text: "🅰️ Baja A berapa kg? (kg of A)",
          options: last?.type === "stock_ab" ? [{ label: `Macam dulu: ${formatQty(last.stockAb.aKg, "kg")}`, value: String(last.stockAb.aKg) }] : [],
        };
      },
      parse: number(1000, "5"),
    },
    {
      key: "bKg",
      ask: (fc) => ({ text: "🅱️ Baja B berapa kg? (kg of B)", options: [{ label: `Sama dengan A (${formatQty(fc.draft.aKg as number, "kg")})`, value: String(fc.draft.aKg) }] }),
      parse: number(1000, "5"),
    },
    {
      key: "waterL",
      ask: (fc) => {
        const last = lastStock(fc);
        const sizes = unique([STOCK_TANK_L, ...(last?.type === "stock_ab" ? [last.stockAb.waterL] : [])]);
        return { text: "💧 Air setiap tangki berapa liter? (Water in each tank)", options: sizes.map((s) => ({ label: `${s} L`, value: String(s) })) };
      },
      parse: number(100_000, "140"),
    },
    {
      key: "extra",
      auto: (fc) => (tambahan(fc).length === 0 ? { value: DONE } : undefined),
      ask: (fc) => {
        const added = extras(fc).map((x) => x.productId);
        return {
          text: extras(fc).length
            ? `Dah masuk dalam A: ${extras(fc).map((x) => itemText(x, fc.catalog.products)).join(", ")}\nAda lagi Baja Tambahan? (Any more?)`
            : "➕ Ada campur Baja Tambahan dalam A? (Extra fertilizer in A?)",
          options: [
            ...tambahan(fc).filter((p) => !added.includes(p.id)).slice(0, 8).map((p) => ({ label: p.name, value: p.id })),
            { label: extras(fc).length ? "✅ Cukup (done)" : "❌ Tiada (none)", value: DONE },
          ],
        };
      },
      parse: (t, fc) => {
        if (t === DONE) return { value: DONE };
        const found = matchProduct(t, tambahan(fc));
        if (found) return "product" in found ? { value: found.product.id } : found;
        return { error: "Tak jumpa. Pilih butang, atau tambah dulu di 📦 Main Supplies. (Not found.)" };
      },
    },
    {
      key: "extraQty",
      skip: (fc) => fc.draft.extra === DONE,
      ask: (fc) => {
        const p = productById(fc, fc.draft.extra)!;
        return { text: `📏 Berapa ${p.unit} ${p.name}? (Amount)` };
      },
      parse: (t, fc) => amountFor(productById(fc, fc.draft.extra), t),
      apply: (fc, value) => {
        const p = productById(fc, fc.draft.extra)!;
        fc.draft.extras = [...extras(fc), { productId: p.id, quantity: value as number, unit: p.unit }];
        fc.draft.extraQty = value;
      },
      after: () => ({ goto: "extra", clear: ["extra", "extraQty"] }),
    },
    whenStep,
  ],
  summary: (fc) => {
    const d = fc.draft as { aKg: number; bKg: number; waterL: number };
    const ab = productById(fc, fc.draft.ab);
    return lines(
      "🪣 STOCK AB — semak dulu: (check first)",
      `📅 ${whenLabel(fc)}`,
      `🅰️ A ${formatQty(d.aKg, "kg")} dalam ${formatQty(d.waterL, "L")} air`,
      ...extras(fc).map((x) => `     + ${itemText(x, fc.catalog.products)}`),
      `🅱️ B ${formatQty(d.bKg, "kg")} dalam ${formatQty(d.waterL, "L")} air`,
      ab && `📦 Dari stok: ${ab.name}`,
    );
  },
  build: (fc) => {
    const d = fc.draft as { aKg: number; bKg: number; waterL: number; ab?: string };
    return {
      kind: "activity",
      products: newProducts(fc.draft),
      activity: {
        id: randomUUID(),
        type: "stock_ab",
        occurredAt: occurredAt(fc),
        photos: [],
        stockAb: { productId: d.ab, aKg: d.aKg, bKg: d.bKg, waterL: d.waterL, extras: extras(fc) },
      },
    };
  },
};

// ── 💧 Daily drip ──────────────────────────────────────────────────────────

const lastDrip = (fc: FlowCtx) => fc.catalog.readings.find((r) => r.kind === "drip" && r.litres !== undefined);

const drip: Flow = {
  id: "drip",
  title: "💧 Titisan harian (Daily drip)",
  steps: [
    {
      key: "litres",
      ask: (fc) => {
        const last = lastDrip(fc)?.litres;
        return { text: "💧 Berapa liter air ke titisan? (Litres)", options: last ? [{ label: `Macam dulu: ${formatQty(last, "L")}`, value: String(last) }] : [] };
      },
      parse: number(1_000_000, "500"),
    },
    {
      key: "time",
      ask: (fc) => ({ text: "🕐 Pukul berapa? Contoh: 10am, 2.30pm (Time)", options: [{ label: `Sekarang (${fc.nowTime})`, value: fc.nowTime }] }),
      parse: (t) => {
        const time = parseTime(t);
        return time ? { value: time } : { error: "Taip masa, contoh: 10am atau 14:30 (time)" };
      },
    },
    ecStep,
    { key: "ph", ask: () => ({ text: "🧪 Bacaan pH? Taip nombor, contoh 6.0 (pH reading)", options: [skipOption] }), parse: optionalNumber(14, "6.0") },
  ],
  summary: (fc) => {
    const d = fc.draft as { litres: number; time: string; ec?: number; ph?: number };
    return lines(
      "💧 TITISAN HARIAN — semak dulu: (check first)",
      `📅 ${formatShort(fc.today)}, ${d.time}`,
      `💧 ${formatQty(d.litres, "L")}`,
      (d.ec !== undefined || d.ph !== undefined) && `⚡ EC ${d.ec ?? "-"}   🧪 pH ${d.ph ?? "-"}`,
    );
  },
  build: (fc) => {
    const d = fc.draft as { litres: number; time: string; ec?: number; ph?: number };
    return { kind: "reading", reading: { id: randomUUID(), kind: "drip", occurredAt: atTime(fc.today, d.time), litres: d.litres, ec: d.ec, ph: d.ph } };
  },
};

// ── 🌱 Polybag (morning / evening) ────────────────────────────────────────

// If he logs the morning reading in the afternoon, it is put at 8 am (5 pm for evening).
const polybagTime = (fc: FlowCtx, period: Period) =>
  periodOfTime(fc.nowTime) === period ? atTime(fc.today, fc.nowTime) : atTime(fc.today, period === "morning" ? "08:00" : "17:00");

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
        const s = t.trim().toLowerCase();
        if (["morning", "pagi"].includes(s)) return { value: "morning" };
        if (["evening", "petang", "ptg"].includes(s)) return { value: "evening" };
        return { error: "Pilih Pagi atau Petang. (Pick a button.)" };
      },
    },
    ecStep,
    {
      key: "ph",
      ask: () => ({ text: "🧪 Bacaan pH? Taip nombor, contoh 6.0 (pH reading)", options: [skipOption] }),
      parse: (t, fc) => {
        if (t === SKIP && fc.draft.ec === undefined) return { error: "Isi EC atau pH, sekurang-kurangnya satu. (Enter EC or pH.)" };
        return optionalNumber(14, "6.0")(t);
      },
    },
  ],
  summary: (fc) => {
    const d = fc.draft as { period: Period; ec?: number; ph?: number };
    return lines(
      "🌱 POLYBAG — semak dulu: (check first)",
      `📅 ${formatShort(fc.today)}, ${PERIOD_MALAY[d.period].toLowerCase()}`,
      `⚡ EC ${d.ec ?? "-"}   🧪 pH ${d.ph ?? "-"}`,
    );
  },
  build: (fc) => {
    const d = fc.draft as { period: Period; ec?: number; ph?: number };
    return { kind: "reading", reading: { id: randomUUID(), kind: "polybag", occurredAt: polybagTime(fc, d.period), period: d.period, ec: d.ec, ph: d.ph } };
  },
};

// ── 🧪 Racun + Foliar ─────────────────────────────────────────────────────

const TARGETS = ["Thrips", "Kulat", "Tungau", "Ulat", "Lalat putih", "Kutu daun"];
const sprayItems = (fc: FlowCtx) => (fc.draft.items as Item[] | undefined) ?? [];
const sprayPool = (fc: FlowCtx) => fc.catalog.products.filter((p) => p.category === "racun" || p.category === "foliar");
const lastSprayWith = (fc: FlowCtx, productId: unknown) =>
  fc.catalog.activities.flatMap((a) => (a.type === "spray" ? a.spray.items : [])).find((x) => x.productId === productId);
const lastSpray = (fc: FlowCtx) => fc.catalog.activities.find((a) => a.type === "spray");

const spray: Flow = {
  id: "spray",
  title: "🧪 Racun + Foliar",
  steps: [
    {
      key: "pick",
      skip: (fc) => fc.draft.more === DONE,
      ask: (fc) => {
        const added = sprayItems(fc).map((x) => x.productId);
        // Most recently used first, so the usual products are one tap away.
        const used = fc.catalog.activities.flatMap((a) => (a.type === "spray" ? a.spray.items.map((x) => x.productId) : []));
        const rank = (p: Product) => (used.includes(p.id) ? used.indexOf(p.id) : 9999);
        const pool = sprayPool(fc).filter((p) => !added.includes(p.id)).sort((a, z) => rank(a) - rank(z) || a.name.localeCompare(z.name));
        return {
          text: pool.length
            ? added.length
              ? "🧪 Produk seterusnya? (Next product?)"
              : "🧪 Racun / foliar apa? Pilih satu dulu, boleh tambah lagi lepas ni.\n(Pick one; you can add more after.)"
            : "Belum ada racun / foliar. Tambah dulu di 📦 Main Supplies. (No products yet.)",
          options: pool.slice(0, 10).map((p) => ({ label: `${p.category === "foliar" ? "🍃" : "🐛"} ${p.name}`, value: p.id })),
        };
      },
      parse: (t, fc) => {
        const found = matchProduct(t, sprayPool(fc));
        if (found) return "product" in found ? { value: found.product.id } : found;
        return { error: "Tak jumpa produk tu. Pilih butang, atau tambah dulu di 📦 Main Supplies. (Not found.)" };
      },
    },
    {
      key: "qty",
      skip: (fc) => fc.draft.more === DONE,
      ask: (fc) => {
        const p = productById(fc, fc.draft.pick)!;
        const last = lastSprayWith(fc, p.id);
        return {
          text: `📏 Berapa ${p.unit} ${p.name}? (Amount)`,
          options: last ? [{ label: `Macam dulu: ${friendlyQty(last.quantity, last.unit)}`, value: String(last.quantity) }] : [],
        };
      },
      parse: (t, fc) => amountFor(productById(fc, fc.draft.pick), t),
      apply: (fc, value) => {
        const p = productById(fc, fc.draft.pick)!;
        fc.draft.items = [...sprayItems(fc), { productId: p.id, quantity: value as number, unit: p.unit }];
        fc.draft.qty = value;
      },
    },
    {
      key: "more",
      ask: (fc) => ({
        text: `Dalam campuran: (In the mix)\n${sprayItems(fc).map((x) => `• ${itemText(x, fc.catalog.products)}`).join("\n")}\n\nAda lagi produk? (Any more?)`,
        options: [
          { label: "➕ Tambah produk", value: ADD },
          { label: "✅ Cukup", value: DONE },
        ],
      }),
      parse: (t) => (t === ADD || t === DONE ? { value: t } : { error: "Pilih butang. (Pick a button.)" }),
      after: (fc) => (fc.draft.more === ADD ? { goto: "pick", clear: ["pick", "qty", "more"] } : undefined),
    },
    {
      key: "waterL",
      ask: (fc) => {
        const last = lastSpray(fc);
        const sizes = unique([...(last?.type === "spray" && last.spray.waterL ? [last.spray.waterL] : []), 200, 400]).slice(0, 3);
        return { text: "💧 Campur dengan air berapa liter? (Water, litres)", options: sizes.map((s) => ({ label: `${s} L`, value: String(s) })) };
      },
      parse: number(100_000, "200"),
    },
    {
      key: "target",
      ask: () => ({ text: "🎯 Untuk apa? Tekan atau taip. (Pest / reason)", options: [...TARGETS.map((t) => ({ label: t, value: t })), skipOption] }),
      parse: (t) => (t === SKIP ? { value: "" } : text(200)(t)),
    },
    whenStep,
  ],
  summary: (fc) => {
    const d = fc.draft as { waterL: number; target?: string };
    const safe = safeHarvestOn(dayOf(fc), sprayItems(fc), fc.catalog.products);
    const added = newProducts(fc.draft).map((p) => p.id);
    return lines(
      "🧪 RACUN + FOLIAR — semak dulu: (check first)",
      `📅 ${whenLabel(fc)}`,
      ...sprayItems(fc).map((x) => `• ${itemText(x, fc.catalog.products)}${added.includes(x.productId) ? " 🆕" : ""}`),
      `💧 ${formatQty(d.waterL, "L")} air`,
      d.target && `🎯 ${d.target}`,
      safe > dayOf(fc) ? `⏳ Boleh tuai selepas: ${formatShort(safe)}` : "⏳ Tiada tempoh menunggu dicatat. (No waiting period recorded.)",
    );
  },
  build: (fc) => {
    const d = fc.draft as { waterL: number; target?: string };
    return {
      kind: "activity",
      products: newProducts(fc.draft),
      activity: {
        id: randomUUID(),
        type: "spray",
        occurredAt: occurredAt(fc),
        photos: [],
        spray: { items: sprayItems(fc), waterL: d.waterL, target: d.target || undefined, safeHarvestOn: safeHarvestOn(dayOf(fc), sprayItems(fc), fc.catalog.products) },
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
export function nextQuestion(s: FlowState, catalog: Catalog): { text: string; options: Option[] } | undefined {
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
    return { text: q.text, options: q.options ?? [] };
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
    if (found.length) {
      draft.items = found;
      if (found.length === items.length) draft.more = DONE;
    }
  }
  for (const step of flow.steps) {
    const value = fields[step.key];
    if (value === undefined || value === null || value === "" || step.apply) continue;
    const parsed = step.parse ? step.parse(String(value), makeCtx(draft, catalog)) : { value };
    if (!("error" in parsed)) draft[step.key] = parsed.value;
  }
  return draft;
}
