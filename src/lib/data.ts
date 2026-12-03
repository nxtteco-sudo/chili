import "server-only";
import { connection } from "next/server";
import { addDays, dayKey, diffDays, monthKey } from "./dates";
import { readStore } from "./db";
import { similarProblems } from "./problems";
import { itemsOf, stockOf, type Stock } from "./stock";
import type { Activity, ActivityType, FarmData, PhotoLog, Problem, Product, Purchase, Reading, ReadingKind } from "./types";

// Every page reads through these functions. Data comes from Supabase via
// readStore(), loaded once per request and filtered here.

async function farm(): Promise<FarmData> {
  await connection();
  const store = await readStore();
  return { today: dayKey(new Date()), ...store };
}

const sinceDay = (today: string, days?: number) => (days === undefined ? undefined : addDays(today, -days));
const has = (q: string | undefined, ...parts: (string | undefined)[]) => !q || parts.filter(Boolean).join(" ").toLowerCase().includes(q);

export async function getToday() {
  return (await farm()).today;
}

export async function getProducts(): Promise<Product[]> {
  return (await farm()).products;
}

export async function getProduct(id: string) {
  return (await farm()).products.find((p) => p.id === id);
}

// ── Main Supplies ─────────────────────────────────────────────────────────

export async function getPurchases(filter: { productId?: string; sinceDays?: number; q?: string } = {}): Promise<Purchase[]> {
  const { purchases, products, today } = await farm();
  const from = sinceDay(today, filter.sinceDays);
  const q = filter.q?.trim().toLowerCase();
  return purchases.filter(
    (p) =>
      (!filter.productId || p.productId === filter.productId) &&
      (!from || dayKey(p.occurredAt) >= from) &&
      has(q, "beli bought supplies", products.find((x) => x.id === p.productId)?.name, p.rawMessage),
  );
}

export type SupplyRow = { product: Product; stock: Stock; uses: number; lastUsed?: string; lastBought?: string };

export async function getSupplies(): Promise<SupplyRow[]> {
  const { products, purchases, activities } = await farm();
  return products.map((product) => {
    const used = activities.filter((a) =>
      product.category === "baja_ab"
        ? a.type === "stock_ab" && (a.stockAb.productId ?? product.id) === product.id
        : itemsOf(a).some((x) => x.productId === product.id),
    );
    return {
      product,
      stock: stockOf(product, purchases, activities, products),
      uses: used.length,
      lastUsed: used[0] && dayKey(used[0].occurredAt),
      lastBought: purchases.find((p) => p.productId === product.id)?.occurredAt.slice(0, 10),
    };
  });
}

// ── Records ───────────────────────────────────────────────────────────────

export type ActivityFilter = { type?: ActivityType; q?: string; sinceDays?: number; productId?: string };

export async function getActivities(filter: ActivityFilter = {}) {
  const { activities, products, today } = await farm();
  const q = filter.q?.trim().toLowerCase();
  const from = sinceDay(today, filter.sinceDays);
  return activities.filter((a) => {
    if (filter.type && a.type !== filter.type) return false;
    if (from && dayKey(a.occurredAt) < from) return false;
    const ids = [...itemsOf(a).map((x) => x.productId), ...(a.type === "stock_ab" && a.stockAb.productId ? [a.stockAb.productId] : [])];
    if (filter.productId && !ids.includes(filter.productId)) return false;
    if (q) {
      const names = ids.flatMap((id) => {
        const p = products.find((x) => x.id === id);
        return [p?.name, p?.activeIngredient];
      });
      const words = a.type === "spray" ? "racun foliar spray sembur" : "stock ab baja a b stok";
      if (!has(q, words, ...names, a.notes, a.rawMessage, a.type === "spray" ? a.spray.target : undefined)) return false;
    }
    return true;
  });
}

export async function getActivity(id: string) {
  return (await farm()).activities.find((a) => a.id === id);
}

export async function getReadings(filter: { kind?: ReadingKind; sinceDays?: number; q?: string } = {}): Promise<Reading[]> {
  const { readings, today } = await farm();
  const from = sinceDay(today, filter.sinceDays);
  const q = filter.q?.trim().toLowerCase();
  return readings.filter(
    (r) =>
      (!filter.kind || r.kind === filter.kind) &&
      (!from || dayKey(r.occurredAt) >= from) &&
      has(q, r.kind === "drip" ? "drip titisan ec ph litres" : "polybag pagi petang morning evening ec ph", r.rawMessage),
  );
}

export async function getReading(id: string) {
  return (await farm()).readings.find((r) => r.id === id);
}

export async function getLastByType() {
  const { activities, readings } = await farm();
  return {
    stock_ab: activities.find((a) => a.type === "stock_ab"),
    spray: activities.find((a) => a.type === "spray"),
    drip: readings.find((r) => r.kind === "drip"),
    polybag: readings.find((r) => r.kind === "polybag"),
  };
}

// The latest racun waiting period still running, if any.
export async function getHarvestSafety() {
  const { activities, today } = await farm();
  let blocking: Extract<Activity, { type: "spray" }> | undefined;
  for (const a of activities) {
    if (a.type !== "spray") continue;
    if (diffDays(today, dayKey(a.occurredAt)) > 60) break;
    if (a.spray.safeHarvestOn > today && (!blocking || a.spray.safeHarvestOn > blocking.spray.safeHarvestOn)) blocking = a;
  }
  return { today, blocking };
}

// ── Problems ──────────────────────────────────────────────────────────────

export async function getProblems(filter: { q?: string } = {}) {
  const { problems } = await farm();
  const terms = filter.q?.trim().toLowerCase().split(/\s+/).filter(Boolean) ?? [];
  return problems.filter((p) => {
    const hay = [p.title, p.solution].join(" ").toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
}

export async function getProblem(id: string) {
  return (await farm()).problems.find((p) => p.id === id);
}

export async function getSimilarProblems(problem: Problem) {
  return similarProblems(problem.title, (await farm()).problems, problem.id);
}

// Photos sent to the old bot that were just logged, newest first.
export async function getPhotoLogs(filter: { sinceDays?: number; q?: string } = {}): Promise<PhotoLog[]> {
  const { photoLogs, today } = await farm();
  const from = sinceDay(today, filter.sinceDays);
  const q = filter.q?.trim().toLowerCase();
  return photoLogs.filter((p) => (!from || dayKey(p.occurredAt) >= from) && has(q, "photo gambar", p.caption));
}

// ── Reports ───────────────────────────────────────────────────────────────

export type ReadingPoint = { date: string; id: string; ec?: number; ph?: number; litres?: number; period?: Reading["period"] };

// Oldest first, for charts.
export async function getReadingSeries(kind: ReadingKind, sinceDays?: number): Promise<ReadingPoint[]> {
  return (await getReadings({ kind, sinceDays }))
    .map((r) => ({ date: dayKey(r.occurredAt), id: r.id, ec: r.ec, ph: r.ph, litres: r.litres, period: r.period }))
    .reverse();
}

// Drip litres per day (all drip records of a day added up), oldest first.
export async function getDripLitresByDay(days: number) {
  const { readings, today } = await farm();
  return Array.from({ length: days }, (_, i) => addDays(today, i - days + 1)).map((day) => ({
    day,
    litres: readings.filter((r) => r.kind === "drip" && dayKey(r.occurredAt) === day).reduce((s, r) => s + (r.litres ?? 0), 0),
  }));
}

export type MonthUsage = { month: string; aKg: number; bKg: number; stockMixes: number; sprays: number };

export async function getMonthlyUsage(months: string[]): Promise<MonthUsage[]> {
  const { activities } = await farm();
  return months.map((month) => {
    const inMonth = activities.filter((a) => monthKey(dayKey(a.occurredAt)) === month);
    const mixes = inMonth.filter((a): a is Extract<Activity, { type: "stock_ab" }> => a.type === "stock_ab");
    return {
      month,
      aKg: mixes.reduce((s, a) => s + a.stockAb.aKg, 0),
      bKg: mixes.reduce((s, a) => s + a.stockAb.bKg, 0),
      stockMixes: mixes.length,
      sprays: inMonth.filter((a) => a.type === "spray").length,
    };
  });
}

// Resistance check: the same racun (active ingredient) in 3 of the last 5 sprays.
export async function getSprayRotation() {
  const { activities, products } = await farm();
  const recent = activities
    .filter((a): a is Extract<Activity, { type: "spray" }> => a.type === "spray")
    .flatMap((a) =>
      a.spray.items.flatMap((x) => {
        const p = products.find((y) => y.id === x.productId);
        return p?.category === "racun" ? [{ activity: a, product: p, ingredient: p.activeIngredient || p.name }] : [];
      }),
    )
    .slice(0, 8);
  const lastSprays = [...new Set(recent.map((r) => r.activity.id))].slice(0, 5);
  const counts = new Map<string, number>();
  for (const id of lastSprays)
    for (const ing of new Set(recent.filter((r) => r.activity.id === id).map((r) => r.ingredient))) counts.set(ing, (counts.get(ing) ?? 0) + 1);
  const warnings = [...counts].filter(([, n]) => n >= 3).map(([ingredient, n]) => ({ ingredient, n }));
  return { recent, warnings };
}
