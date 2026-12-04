"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { atTime } from "@/lib/dates";
import { requireMember } from "@/lib/auth";
import {
  deleteActivityRow,
  deletePhotoFiles,
  deletePhotoLogRow,
  deleteProblemRow,
  deleteProductRow,
  deletePurchaseRow,
  deleteReadingRow,
  photoFileExists,
  readStore,
  saveActivityRow,
  saveProblemRow,
  saveProductRow,
  savePurchaseRow,
  saveReadingRow,
  type Store,
} from "@/lib/db";
import { average, safeHarvestOn } from "@/lib/describe";
import { Fields, type FormState } from "@/lib/form-fields";
import { CATEGORIES, MAX_BAGS, UNITS } from "@/lib/labels";
import { itemsOf } from "@/lib/stock";
import { convertQty } from "@/lib/units";
import type { Activity, Category, Item, Photo, Problem, Product, Reading, Sample } from "@/lib/types";

// Server actions can be called directly with a POST, so every one starts with
// requireMember(); Row Level Security in Supabase is the second line of defence.

const MAX_PHOTOS = 10;

function done(path: string): never {
  revalidatePath("/", "layout");
  redirect(path);
}

function safeReturn(path: string | undefined) {
  return path && path.startsWith("/") && !path.startsWith("//") ? path : undefined;
}

async function resolvePhotos(f: Fields, existing: Photo[]) {
  if (f.bool("uploading")) f.errors.photos = "Wait for the photos to finish uploading.";
  const keep = new Set(f.list("keepPhotoIds"));
  const added = f.list("newPhotoIds");
  for (const id of added) if (!(await photoFileExists(id))) f.errors.photos = "A photo didn't upload. Remove it and try again.";
  const photos: Photo[] = [...existing.filter((p) => keep.has(p.id)), ...added.map((id) => ({ id, caption: "", url: `/photos/${id}` }))];
  if (photos.length > MAX_PHOTOS) f.errors.photos = `Up to ${MAX_PHOTOS} photos.`;
  const removed = existing.filter((p) => !keep.has(p.id) && p.url).map((p) => p.id);
  return { photos, removed };
}

const allPhotoIds = (photos: Photo[]) => photos.filter((p) => p.url).map((p) => p.id);

// Product rows arrive as parallel lists (productId + amount); blank rows are skipped.
// Amounts are typed in the product's own unit.
function parseItems(f: Fields, fd: FormData, store: Store, categories: Category[], field: string, label: string): Item[] {
  const ids = fd.getAll(`${field}ProductId`).map(String);
  const qtys = fd.getAll(`${field}Qty`).map((v) => String(v).trim().replace(",", "."));
  const out: Item[] = [];
  ids.forEach((pid, i) => {
    const raw = qtys[i] ?? "";
    if (!pid && !raw) return;
    const product = store.products.find((p) => p.id === pid && categories.includes(p.category));
    const qty = Number(raw);
    if (!product) f.errors[field] = `Choose a ${label} for each row`;
    else if (!raw || !Number.isFinite(qty) || qty <= 0) f.errors[field] = `Enter an amount for ${product.name}`;
    else out.push({ productId: product.id, quantity: qty, unit: product.unit });
  });
  return out;
}

// ── Records: Racun + Foliar, Stock AB ─────────────────────────────────────

export async function saveActivity(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireMember();
  const f = new Fields(fd);
  const id = f.str("id", "Id");
  const type = f.oneOf("type", "Type", ["spray", "stock_ab"] as const);
  const date = f.date("date", "Date");
  const time = f.time("time", "Time");
  const notes = f.str("notes", "Notes", { max: 2000 });

  const store = await readStore();
  const existing = id ? store.activities.find((a) => a.id === id) : undefined;
  if (id && !existing) return { error: "This record no longer exists." };
  if (existing && existing.type !== type) return { error: "A record's type can't be changed." };
  const { photos, removed } = await resolvePhotos(f, existing?.photos ?? []);

  const base = {
    id: existing?.id ?? randomUUID(),
    occurredAt: atTime(date ?? "", time ?? ""),
    notes,
    rawMessage: existing?.rawMessage,
    photos,
  };

  let activity: Activity | undefined;
  if (type === "spray") {
    const items = parseItems(f, fd, store, ["racun", "foliar"], "item", "product");
    if (f.ok && items.length === 0) f.errors.item = "Add at least one racun or foliar";
    const waterL = f.num("waterL", "Water", { positive: true, max: 100_000 });
    const target = f.str("target", "Pest / reason", { max: 200 });
    const polybags = f.num("polybags", "Total poly bags", { positive: true, int: true, max: 1_000_000 });
    if (!f.ok) return f.state();
    activity = { ...base, type, spray: { items, waterL, target, polybags, safeHarvestOn: safeHarvestOn(date!, items, store.products) } };
  } else if (type === "stock_ab") {
    const productId = f.str("abProductId", "Baja AB");
    if (productId && !store.products.some((p) => p.id === productId && p.category === "baja_ab")) f.errors.abProductId = "Choose a Baja AB from the list";
    const aKg = f.num("aKg", "A", { required: true, positive: true, max: 1000 });
    const bKg = f.num("bKg", "B", { required: true, positive: true, max: 1000 });
    const waterL = f.num("waterL", "Water in A", { required: true, positive: true, max: 100_000 });
    const bWaterL = f.num("bWaterL", "Water in B", { required: true, positive: true, max: 100_000 });
    const extras = parseItems(f, fd, store, ["baja_tambahan"], "extra", "Baja Tambahan");
    const extrasB = parseItems(f, fd, store, ["baja_tambahan"], "extraB", "Baja Tambahan");
    if (!f.ok) return f.state();
    activity = { ...base, type, stockAb: { productId: productId || undefined, aKg: aKg!, bKg: bKg!, waterL: waterL!, bWaterL: bWaterL!, extras, extrasB } };
  }
  if (!f.ok || !activity) return f.state();

  await saveActivityRow(activity);
  await deletePhotoFiles(removed);
  done(`/entries/${activity.id}`);
}

export async function deleteActivity(fd: FormData) {
  await requireMember();
  const id = String(fd.get("id") ?? "");
  const a = (await readStore()).activities.find((x) => x.id === id);
  await deleteActivityRow(id);
  await deletePhotoFiles(a ? allPhotoIds(a.photos) : []);
  done("/timeline");
}

// ── Records: daily drip, polybag ──────────────────────────────────────────

export async function saveReading(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireMember();
  const f = new Fields(fd);
  const id = f.str("id", "Id");
  const kind = f.oneOf("kind", "Type", ["drip", "polybag"] as const);
  const date = f.date("date", "Date");
  const time = f.time("time", "Time");
  const litres = kind === "drip" ? f.num("litres", "Litres", { positive: true, max: 1_000_000 }) : undefined;
  const minutes = kind === "drip" ? f.num("minutes", "Minutes", { positive: true, max: 1440 }) : undefined;
  const notes = f.str("notes", "Remark", { max: 1000 });
  const period = kind === "polybag" ? f.oneOf("period", "Morning or evening", ["morning", "evening"] as const) : undefined;
  // Polybag: one EC + pH per polybag; ec / ph saved are their average.
  let samples: Sample[] | undefined;
  let ec: number | undefined;
  let ph: number | undefined;
  if (kind === "polybag") {
    const bags = Math.min(MAX_BAGS, Math.max(1, Number(f.str("bags", "Polybags")) || 1));
    samples = [];
    for (let i = 1; i <= bags; i++) {
      const s = { ec: f.num(`ec${i}`, `Polybag ${i} EC`, { max: 20 }), ph: f.num(`ph${i}`, `Polybag ${i} pH`, { max: 14 }) };
      if (s.ec !== undefined || s.ph !== undefined) samples.push(s);
    }
    ec = average(samples.map((s) => s.ec));
    ph = average(samples.map((s) => s.ph));
  } else {
    ec = f.num("ec", "EC", { max: 20 });
    ph = f.num("ph", "pH", { max: 14 });
  }
  if (f.ok && ec === undefined && ph === undefined && litres === undefined && minutes === undefined)
    f.errors.reading = kind === "drip" ? "Enter the litres, minutes, EC or pH." : "Enter the EC or pH of at least one polybag.";
  const store = await readStore();
  const existing = id ? store.readings.find((r) => r.id === id) : undefined;
  if (id && !existing) return { error: "This reading no longer exists." };
  if (!f.ok) return f.state();
  const reading: Reading = { id: existing?.id ?? randomUUID(), kind: kind!, occurredAt: atTime(date!, time!), litres, minutes, period, ec, ph, samples, notes: notes || undefined, rawMessage: existing?.rawMessage };
  await saveReadingRow(reading);
  done(`/timeline?type=${kind}`);
}

export async function deleteReading(fd: FormData) {
  await requireMember();
  const kind = String(fd.get("kind") ?? "");
  await deleteReadingRow(String(fd.get("id") ?? ""));
  done(kind === "drip" || kind === "polybag" ? `/timeline?type=${kind}` : "/timeline");
}

export async function deletePhotoLog(fd: FormData) {
  await requireMember();
  const id = String(fd.get("id") ?? "");
  const log = (await readStore()).photoLogs.find((p) => p.id === id);
  await deletePhotoLogRow(id);
  await deletePhotoFiles(log ? [log.photoId] : []);
  done("/timeline");
}

// ── Records: problem ──────────────────────────────────────────────────────

export async function saveProblem(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireMember();
  const f = new Fields(fd);
  const id = f.str("id", "Id");
  const title = f.str("title", "What's wrong", { required: true, max: 300 });
  const solution = f.str("solution", "Solution", { max: 2000 });
  const foundOn = f.date("foundOn", "Date");
  const store = await readStore();
  const existing = id ? store.problems.find((p) => p.id === id) : undefined;
  if (id && !existing) return { error: "This problem no longer exists." };
  const { photos, removed } = await resolvePhotos(f, existing?.photos ?? []);
  if (!f.ok) return f.state();
  const problem: Problem = { id: existing?.id ?? randomUUID(), title: title!, solution, foundOn: foundOn!, photos, rawMessage: existing?.rawMessage };
  await saveProblemRow(problem);
  await deletePhotoFiles(removed);
  done(`/problems/${problem.id}`);
}

export async function deleteProblem(fd: FormData) {
  await requireMember();
  const id = String(fd.get("id") ?? "");
  const p = (await readStore()).problems.find((x) => x.id === id);
  await deleteProblemRow(id);
  await deletePhotoFiles(p ? allPhotoIds(p.photos) : []);
  done("/problems");
}

// ── Main Supplies ─────────────────────────────────────────────────────────

export async function savePurchase(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireMember();
  const f = new Fields(fd);
  const productId = f.str("productId", "Product", { required: true });
  const quantity = f.num("quantity", "Amount", { required: true, positive: true });
  const unit = f.str("unit", "Unit", { required: true });
  const date = f.date("date", "Date");
  const store = await readStore();
  const product = store.products.find((p) => p.id === productId);
  if (productId && !product) f.errors.productId = "Choose a product from the list";
  const qty = product && quantity && unit ? convertQty(quantity, unit, product.unit) : undefined;
  if (product && quantity && unit && qty === undefined) f.errors.unit = `${product.name} is measured in ${product.unit}`;
  if (!f.ok) return f.state();
  await savePurchaseRow({ id: randomUUID(), productId: product!.id, quantity: qty!, unit: product!.unit, occurredAt: atTime(date!, "08:00"), groupId: randomUUID() });
  done(`/supplies/${product!.id}`);
}

export async function deletePurchase(fd: FormData) {
  await requireMember();
  const id = String(fd.get("id") ?? "");
  const p = (await readStore()).purchases.find((x) => x.id === id);
  await deletePurchaseRow(id);
  done(p ? `/supplies/${p.productId}` : "/supplies");
}

const productUsed = (store: Store, id: string) =>
  store.activities.some((a) => itemsOf(a).some((x) => x.productId === id) || (a.type === "stock_ab" && a.stockAb.productId === id));

export async function saveProduct(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireMember();
  const f = new Fields(fd);
  const id = f.str("id", "Id");
  const name = f.str("name", "Name", { required: true, max: 100 });
  const category = f.oneOf("category", "Category", CATEGORIES);
  const unit = category === "baja_ab" ? "set" : f.oneOf("unit", "Unit", UNITS);
  const activeIngredient = category === "racun" ? f.str("activeIngredient", "Active ingredient", { max: 100 }) : undefined;
  const phiDays = category === "racun" ? f.num("phiDays", "Waiting period", { int: true, max: 365 }) : undefined;
  const notes = f.str("notes", "Notes", { max: 1000 });
  const returnTo = safeReturn(f.str("returnTo", "Return"));

  const store = await readStore();
  const existing = id ? store.products.find((p) => p.id === id) : undefined;
  if (id && !existing) return { error: "This product no longer exists." };
  if (name && store.products.some((p) => p.id !== id && p.name.toLowerCase() === name.toLowerCase())) f.errors.name = "A product with this name already exists";
  const used = existing && (productUsed(store, existing.id) || store.purchases.some((p) => p.productId === existing.id));
  // Racun and foliar can swap (both are sprayed); other changes would break the records.
  const sprayed = (c?: Category) => c === "racun" || c === "foliar";
  if (used && category !== existing.category && !(sprayed(category) && sprayed(existing.category)))
    f.errors.category = "Already in records, so it can only switch between Racun and Foliar";
  if (used && unit && convertQty(1, unit, existing.unit) === undefined) f.errors.unit = `Already in records: use ${existing.unit} or a matching unit`;
  if (!f.ok) return f.state();

  const product: Product = {
    id: existing?.id ?? randomUUID(),
    name: name!,
    category: category!,
    unit: used ? existing.unit : unit!,
    activeIngredient,
    phiDays,
    notes,
  };
  await saveProductRow(product);
  done(returnTo ? `${returnTo}${returnTo.includes("?") ? "&" : "?"}product=${product.id}` : `/supplies/${product.id}`);
}

export async function deleteProduct(fd: FormData) {
  await requireMember();
  const id = String(fd.get("id") ?? "");
  const store = await readStore();
  if (!productUsed(store, id) && !store.purchases.some((p) => p.productId === id)) await deleteProductRow(id);
  done("/supplies");
}
