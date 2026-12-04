import "server-only";
import { randomUUID } from "node:crypto";
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { farmIso } from "./dates";
import { CATEGORY_LABEL } from "./labels";
import { createClient } from "./supabase/server";
import type { Activity, Item, Photo, PhotoLog, Problem, Product, Purchase, Reading } from "./types";

// Supabase data access. Reads run as the logged-in user, so Row Level Security
// limits them to farm members. The farm is small, so pages load whole tables
// once per request and filter in src/lib/data.ts; writes go row by row.
// The bot uses the same row mappers with the service role (src/lib/bot/store.ts).

export type Store = {
  products: Product[];
  purchases: Purchase[]; // newest first
  activities: Activity[]; // newest first
  readings: Reading[]; // newest first
  problems: Problem[]; // newest first
  photoLogs: PhotoLog[]; // newest first
};

const PHOTO_BUCKET = "photos";
const PAGE = 1000; // PostgREST's default row limit per request

type Row = Record<string, unknown>;
const opt = <T>(v: unknown) => (v === null || v === undefined ? undefined : (v as T));
const optNum = (v: unknown) => (v === null || v === undefined ? undefined : Number(v));

async function selectAll(sb: SupabaseClient, table: string, order: [string, boolean][]) {
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    let q = sb.from(table).select("*").range(from, from + PAGE - 1);
    for (const [col, ascending] of order) q = q.order(col, { ascending });
    const { data, error } = await q;
    if (error) throw new Error(`Loading ${table}: ${error.message}`);
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

function check(error: { message: string } | null, what: string) {
  if (error) throw new Error(`${what}: ${error.message}`);
}

// ── Row ↔ app shape ───────────────────────────────────────────────────────

export const toProduct = (r: Row): Product => ({
  id: r.id as string,
  name: r.name as string,
  category: r.category as Product["category"],
  unit: r.unit as string,
  activeIngredient: opt(r.active_ingredient),
  phiDays: opt(r.phi_days),
  notes: opt(r.notes),
});
export const fromProduct = (p: Product) => ({
  id: p.id,
  name: p.name,
  category: p.category,
  subtype: CATEGORY_LABEL[p.category], // old required column
  unit: p.unit,
  active_ingredient: p.activeIngredient ?? null,
  phi_days: p.phiDays ?? null,
  notes: p.notes ?? null,
});

export const toPurchase = (r: Row): Purchase => ({
  id: r.id as string,
  productId: r.product_id as string,
  quantity: Number(r.quantity),
  unit: r.unit as string,
  occurredAt: farmIso(r.occurred_at as string),
  groupId: opt(r.group_id),
  rawMessage: opt(r.raw_message),
});
export const fromPurchase = (p: Purchase) => ({
  id: p.id,
  product_id: p.productId,
  quantity: p.quantity,
  unit: p.unit,
  occurred_at: p.occurredAt,
  group_id: p.groupId ?? null,
  raw_message: p.rawMessage ?? null,
});

export function toActivity(r: Row): Activity {
  const base = {
    id: r.id as string,
    occurredAt: farmIso(r.occurred_at as string),
    notes: opt<string>(r.notes),
    rawMessage: opt<string>(r.raw_message),
    photos: (r.photos as Photo[]) ?? [],
  };
  const d = r.details as Record<string, unknown>;
  if (r.type === "stock_ab")
    return {
      ...base,
      type: "stock_ab",
      stockAb: {
        productId: opt(d.productId),
        aKg: Number(d.aKg),
        bKg: Number(d.bKg),
        waterL: Number(d.waterL),
        bWaterL: optNum(d.bWaterL) ?? Number(d.waterL),
        extras: (d.extras as Item[]) ?? [],
        extrasB: (d.extrasB as Item[]) ?? [],
      },
    };
  return {
    ...base,
    type: "spray",
    spray: {
      items: (d.items as Item[]) ?? [],
      waterL: optNum(d.waterL),
      target: opt(d.target),
      polybags: optNum(d.polybags),
      safeHarvestOn: d.safeHarvestOn as string,
    },
  };
}
export const fromActivity = (a: Activity) => ({
  id: a.id,
  type: a.type,
  occurred_at: a.occurredAt,
  details: a.type === "spray" ? a.spray : a.stockAb,
  notes: a.notes ?? null,
  raw_message: a.rawMessage ?? null,
  photos: a.photos,
});

export const toReading = (r: Row): Reading => ({
  id: r.id as string,
  kind: (r.kind as Reading["kind"]) ?? "drip",
  occurredAt: farmIso(r.occurred_at as string),
  litres: optNum(r.litres),
  minutes: optNum(r.minutes),
  ec: optNum(r.ec),
  ph: optNum(r.ph),
  period: opt(r.period),
  notes: opt(r.notes),
  samples: opt(r.samples),
  rawMessage: opt(r.raw_message),
});
export const fromReading = (d: Reading) => ({
  id: d.id,
  kind: d.kind,
  occurred_at: d.occurredAt,
  litres: d.litres ?? null,
  minutes: d.minutes ?? null,
  ec: d.ec ?? null,
  ph: d.ph ?? null,
  period: d.period ?? null,
  notes: d.notes ?? null,
  samples: d.samples ?? null,
  raw_message: d.rawMessage ?? null,
});

export const toProblem = (r: Row): Problem => ({
  id: r.id as string,
  title: r.title as string,
  solution: opt(r.solution),
  foundOn: r.found_on as string,
  photos: (r.photos as Photo[]) ?? [],
  rawMessage: opt(r.raw_message),
});
export const fromProblem = (p: Problem) => ({
  id: p.id,
  title: p.title,
  solution: p.solution ?? null,
  found_on: p.foundOn,
  photos: p.photos,
  raw_message: p.rawMessage ?? null,
});

export const toPhotoLog = (r: Row): PhotoLog => ({
  id: r.id as string,
  occurredAt: farmIso(r.occurred_at as string),
  photoId: r.photo_id as string,
  caption: opt(r.caption),
});

// ── Reads ─────────────────────────────────────────────────────────────────

const NEWEST: [string, boolean][] = [["occurred_at", false], ["id", true]];

// One load per request, shared by every data function a page calls.
export const readStore = cache(async (): Promise<Store> => {
  const sb = await createClient();
  const [products, purchases, activities, readings, problems, photoLogs] = await Promise.all([
    selectAll(sb, "products", [["name", true]]),
    selectAll(sb, "purchases", NEWEST),
    selectAll(sb, "activities", NEWEST),
    selectAll(sb, "drip_readings", NEWEST),
    selectAll(sb, "problems", [["found_on", false], ["created_at", false]]),
    selectAll(sb, "photo_logs", NEWEST),
  ]);
  return {
    products: products.map(toProduct),
    purchases: purchases.map(toPurchase),
    activities: activities.map(toActivity),
    readings: readings.map(toReading),
    problems: problems.map(toProblem),
    photoLogs: photoLogs.map(toPhotoLog),
  };
});

// ── Writes ────────────────────────────────────────────────────────────────

async function upsert(table: string, row: Row, what: string) {
  const sb = await createClient();
  const { error } = await sb.from(table).upsert(row);
  check(error, what);
}

async function remove(table: string, id: string, what: string) {
  const sb = await createClient();
  const { error } = await sb.from(table).delete().eq("id", id);
  check(error, what);
}

export const saveActivityRow = (a: Activity) => upsert("activities", fromActivity(a), "Saving record");
export const deleteActivityRow = (id: string) => remove("activities", id, "Deleting record");

export const saveReadingRow = (d: Reading) => upsert("drip_readings", fromReading(d), "Saving reading");
export const deleteReadingRow = (id: string) => remove("drip_readings", id, "Deleting reading");

export const savePurchaseRow = (p: Purchase) => upsert("purchases", fromPurchase(p), "Saving purchase");
export const deletePurchaseRow = (id: string) => remove("purchases", id, "Deleting purchase");

export const deletePhotoLogRow = (id: string) => remove("photo_logs", id, "Deleting photo");

export const saveProductRow = (p: Product) => upsert("products", fromProduct(p), "Saving product");
export const deleteProductRow = (id: string) => remove("products", id, "Deleting product");

export const saveProblemRow = (p: Problem) => upsert("problems", fromProblem(p), "Saving problem");
export const deleteProblemRow = (id: string) => remove("problems", id, "Deleting problem");

// ── Photos (private Supabase Storage bucket) ──────────────────────────────

const PHOTO_ID = /^[0-9a-f-]{36}$/;
const photoPath = (id: string) => (PHOTO_ID.test(id) ? `${id}.jpg` : null);

export async function savePhotoFile(bytes: Uint8Array): Promise<string> {
  const id = randomUUID();
  const sb = await createClient();
  const { error } = await sb.storage.from(PHOTO_BUCKET).upload(photoPath(id)!, bytes, {
    contentType: "image/jpeg",
    upsert: false,
  });
  check(error, "Uploading photo");
  return id;
}

export async function readPhotoFile(id: string): Promise<Blob | null> {
  const path = photoPath(id);
  if (!path) return null;
  const sb = await createClient();
  const { data, error } = await sb.storage.from(PHOTO_BUCKET).download(path);
  return error ? null : data;
}

export async function photoFileExists(id: string) {
  const path = photoPath(id);
  if (!path) return false;
  const sb = await createClient();
  const { data } = await sb.storage.from(PHOTO_BUCKET).exists(path);
  return Boolean(data);
}

export async function deletePhotoFiles(ids: string[]) {
  const paths = ids.map(photoPath).filter((p): p is string => Boolean(p));
  if (paths.length === 0) return;
  const sb = await createClient();
  await sb.storage.from(PHOTO_BUCKET).remove(paths);
}
