import "server-only";
import type { Catalog } from "@/lib/bot/store";
import type { AiItem } from "@/lib/bot/flows";
import type { Category, Period } from "@/lib/types";

// Turns a typed message ("sembur Daltarin 60ml + baja daun 400ml, 200 liter air")
// into the answers the guided flows would have collected. The AI only suggests:
// every value is re-checked by the flow's own validation.

const MODEL = process.env.OPENAI_MODEL ?? "gpt-5.4-mini";

export type NewProduct = { name: string; category: Category; unit: string; quantity?: number; quantityUnit?: string };

export type AiEntry =
  | { type: "supply"; products: NewProduct[]; daysAgo: number }
  | { type: "drip"; litres?: number; minutes?: number; ec?: number; ph?: number; time?: string }
  | { type: "polybag"; ec?: number; ph?: number; period?: Period; time?: string }
  | { type: "stock_ab"; fields: Record<string, unknown> }
  | { type: "spray"; items: AiItem[]; fields: Record<string, unknown> };

const nullable = (type: string, extra: object = {}) => ({ type: [type, "null"], ...extra });
const UNIT_ENUM = ["ml", "g", "L", "kg", "set"];

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["type", "products", "items", "daysAgo", "aKg", "bKg", "waterL", "litres", "minutes", "ec", "ph", "time", "period", "target"],
  properties: {
    type: { type: "string", enum: ["supply", "stock_ab", "drip", "polybag", "spray", "unknown"] },
    products: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "category", "unit", "quantity", "quantityUnit"],
        properties: {
          name: { type: "string" },
          category: { type: "string", enum: ["racun", "foliar", "baja_tambahan", "baja_ab"] },
          unit: { type: "string", enum: UNIT_ENUM },
          quantity: { type: ["number", "null"] },
          quantityUnit: { type: ["string", "null"], enum: [...UNIT_ENUM, null] },
        },
      },
    },
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "category", "quantity", "unit"],
        properties: {
          name: { type: "string" },
          category: { type: "string", enum: ["racun", "foliar"] },
          quantity: { type: ["number", "null"] },
          unit: { type: ["string", "null"], enum: ["ml", "g", "L", "kg", null] },
        },
      },
    },
    daysAgo: nullable("integer"),
    aKg: nullable("number"),
    bKg: nullable("number"),
    waterL: nullable("number"),
    litres: nullable("number"),
    minutes: nullable("number"),
    ec: nullable("number"),
    ph: nullable("number"),
    time: nullable("string"),
    period: nullable("string", { enum: ["morning", "evening", null] }),
    target: nullable("string"),
  },
} as const;

const instructions = (products: string[], today: string) => `You read short farm-log messages from a chili farmer in Malaysia, written in Malay, English or a mix (with typos and short forms), and fill in a form. Today is ${today}.

The farm: chili in polybags, fed by drip. His system:
- Main Supplies = things he bought, in 4 categories: racun (Racun Serangga: insecticide, fungicide, miticide), foliar (leaf feed / baja daun, sprayed with the racun), baja_tambahan (extra fertilizer he mixes into Baja A), baja_ab (Baja AB, bought in sets; 1 set = A 14 kg + B 14 kg).
- Stock AB = he mixes Baja A and Baja B, each in its own tank of water (usually 140 L). This is concentrated stock, not drip water.
- Daily drip = how many litres went to the plants through the drip, how many minutes it ran, the time, and the EC / pH of that water.
- Polybag = EC / pH measured at the polybag, in the morning or the evening.
- Racun + Foliar = he mixes one or more racun / foliar products with water and sprays.

Decide the type:
- "supply": he lists what he bought / received / wants added (beli, stock, tambah produk), without using it. One item in "products" per product.
- "stock_ab": he mixed A and B stock (baja A, baja B, tangki stok, kg of A / B). Fill aKg, bKg (kilograms), waterL (litres per tank) when written.
- "drip": a drip reading: litres to the plants, minutes it ran and/or EC / pH of the drip water, often with a clock time (e.g. "10AM AB Baja EC 1.8 PH 6.0", "drip 500L EC 2.1"). A message that only gives EC / pH with no word about polybag is "drip".
- "polybag": EC / pH measured at the polybag (polybag, pagi / petang reading at the bag). period: "morning" (pagi) or "evening" (petang) if said.
- "spray": he sprayed racun and/or foliar (sembur, spray, racun, baja daun). One item in "items" per product with its amount, and waterL = total water mixed.
- "unknown": anything else.

Rules:
- Only fill what the message says. null for anything not stated. Never guess numbers. Use empty lists for "products" and "items" unless the type needs them.
- time: 24-hour "HH:MM" if a clock time is written ("10AM" -> "10:00", "3pm" -> "15:00", "12.30pm" -> "12:30"), else null.
- daysAgo: 0 for today / tadi, 1 for semalam, 2 for kelmarin, and so on; null if no day is mentioned.
- Product names: if it is the same product as one in this list (allowing for typos), use the list name exactly; otherwise tidy capitalisation, without the pack size. Known products: ${products.length ? products.join(", ") : "(none yet)"}.
- For "supply": quantity is the TOTAL bought and quantityUnit its unit; multiply pack size by number of packs ("2 botol Score 500ml" -> 1000 ml, "Antracol 1KG x3" -> 3 kg). For Baja AB, quantity is the number of SETS and quantityUnit "set" ("BAJA AB 14KG SET 25SET" -> 25 set), and unit "set". unit is how the product is measured: g for powders (WP, WG, SP), ml for liquids (EC, SC, SL), kg for fertilizer, set for Baja AB.
- For "spray" items: quantity and unit as written for that product ("Daltarin 60ml" -> 60 ml). "Baja daun" / leaf fertilizer is foliar.
- target: the pest or reason (thrips, kulat, ulat...), short, as he wrote it.`;

export async function parseLogMessage(text: string, catalog: Catalog, today: string): Promise<AiEntry | null> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return null;
  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      // Telegram gives a webhook about 10 seconds, so give up well before that.
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        model: MODEL,
        reasoning_effort: "none",
        max_completion_tokens: 600,
        response_format: { type: "json_schema", json_schema: { name: "farm_entry", strict: true, schema: SCHEMA } },
        messages: [
          { role: "system", content: instructions(catalog.products.map((p) => p.name), today) },
          { role: "user", content: text.slice(0, 1000) },
        ],
      }),
    });
    if (!res.ok) {
      console.error("AI request failed:", res.status, await res.text());
      return null;
    }
    return toEntry(JSON.parse((await res.json()).choices[0].message.content));
  } catch (error) {
    console.error("AI parse failed:", error);
    return null;
  }
}

const num = (v: unknown, max: number) => (typeof v === "number" && v >= 0 && v <= max ? v : undefined);
const clock = (v: unknown) => (typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : undefined);

function toEntry(p: Record<string, unknown>): AiEntry | null {
  const daysAgo = typeof p.daysAgo === "number" ? p.daysAgo : 0;
  if (p.type === "supply") {
    const products = (p.products as (Omit<NewProduct, "quantity" | "quantityUnit"> & { quantity: number | null; quantityUnit: string | null })[])
      .filter((x) => x.name.trim())
      .slice(0, 20)
      .map(({ quantity, quantityUnit, ...x }) => ({ ...x, ...(quantity && quantityUnit ? { quantity, quantityUnit } : {}) }));
    return products.length ? { type: "supply", products, daysAgo } : null;
  }
  if (p.type === "drip") {
    const e = { litres: num(p.litres, 1_000_000), minutes: num(p.minutes, 1440) || undefined, ec: num(p.ec, 20), ph: num(p.ph, 14), time: clock(p.time) };
    return e.litres === undefined && e.minutes === undefined && e.ec === undefined && e.ph === undefined ? null : { type: "drip", ...e };
  }
  if (p.type === "polybag") {
    const e = { ec: num(p.ec, 20), ph: num(p.ph, 14), time: clock(p.time), period: (p.period ?? undefined) as Period | undefined };
    return e.ec === undefined && e.ph === undefined ? null : { type: "polybag", ...e };
  }
  const fields: Record<string, unknown> = {};
  for (const k of ["aKg", "bKg", "waterL", "target"]) if (p[k] !== null && p[k] !== undefined) fields[k] = p[k];
  if (typeof p.daysAgo === "number") fields.daysAgo = p.daysAgo;
  if (p.type === "stock_ab") return { type: "stock_ab", fields };
  if (p.type === "spray") {
    const items = (p.items as { name: string; category: AiItem["category"]; quantity: number | null; unit: string | null }[])
      .filter((x) => x.name.trim())
      .slice(0, 10)
      .map((x) => ({ name: x.name, category: x.category, quantity: x.quantity ?? undefined, unit: x.unit ?? undefined }));
    return { type: "spray", items, fields };
  }
  return null;
}
