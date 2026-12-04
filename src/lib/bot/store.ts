import "server-only";
import { randomUUID } from "node:crypto";
import type { StorageAdapter } from "grammy";
import { fromActivity, fromProblem, fromProduct, fromPurchase, fromReading, toActivity, toProblem, toProduct, toPurchase, toReading } from "@/lib/db";
import { createAdminClient } from "@/lib/supabase/server";
import type { Activity, Problem, Product, Purchase, Reading } from "@/lib/types";

// Everything the bot reads and writes. The bot has no login session, so it
// uses the service role key (bypasses Row Level Security) and decides who may
// talk to it from the telegram_users table instead.

export type TelegramUser = { telegramId: number; name: string; role: "farmer" | "admin" };

const fail = (what: string, error: { message: string } | null) => {
  if (error) throw new Error(`${what}: ${error.message}`);
};

export async function getTelegramUser(telegramId: number): Promise<TelegramUser | undefined> {
  const { data, error } = await createAdminClient().from("telegram_users").select("*").eq("telegram_id", telegramId).maybeSingle();
  fail("Looking up Telegram user", error);
  return data ? { telegramId, name: data.name, role: data.role } : undefined;
}

// grammY keeps each person's place in a flow here between webhook calls.
export const sessionStorage: StorageAdapter<unknown> = {
  async read(key) {
    const { data } = await createAdminClient().from("bot_sessions").select("state").eq("telegram_id", key).maybeSingle();
    return data?.state;
  },
  async write(key, value) {
    const { error } = await createAdminClient()
      .from("bot_sessions")
      .upsert({ telegram_id: key, state: value, updated_at: new Date().toISOString() });
    fail("Saving bot session", error);
  },
  async delete(key) {
    await createAdminClient().from("bot_sessions").delete().eq("telegram_id", key);
  },
};

// Products plus recent records, for the buttons ("same as last time").
export type Catalog = { products: Product[]; activities: Activity[]; readings: Reading[] };

export async function loadCatalog(): Promise<Catalog> {
  const sb = createAdminClient();
  const [products, activities, readings] = await Promise.all([
    sb.from("products").select("*").order("name"),
    sb.from("activities").select("*").order("occurred_at", { ascending: false }).order("created_at", { ascending: false }).limit(200),
    sb.from("drip_readings").select("*").order("occurred_at", { ascending: false }).limit(50),
  ]);
  for (const r of [products, activities, readings]) fail("Loading farm data", r.error);
  return {
    products: products.data!.map(toProduct),
    activities: activities.data!.map(toActivity),
    readings: readings.data!.map(toReading),
  };
}

// Stock needs every purchase and every use, not just the recent ones.
export async function loadStockData(): Promise<{ products: Product[]; purchases: Purchase[]; activities: Activity[] }> {
  const sb = createAdminClient();
  const [products, purchases, activities] = await Promise.all([
    sb.from("products").select("*").order("name"),
    sb.from("purchases").select("*").range(0, 9999),
    sb.from("activities").select("*").range(0, 9999),
  ]);
  for (const r of [products, purchases, activities]) fail("Loading stock", r.error);
  return { products: products.data!.map(toProduct), purchases: purchases.data!.map(toPurchase), activities: activities.data!.map(toActivity) };
}

export async function loadProblems(): Promise<Problem[]> {
  const { data, error } = await createAdminClient().from("problems").select("*").order("found_on", { ascending: false }).limit(1000);
  fail("Loading problems", error);
  return data!.map(toProblem);
}

// ── Saving what a flow collected ──────────────────────────────────────────

// Everything one flow saves. Returns a token for the "Padam" (undo) button.
export type Save =
  | { kind: "supply"; products: Product[]; purchases: Purchase[] }
  | { kind: "activity"; products: Product[]; activity: Activity }
  | { kind: "reading"; reading: Reading }
  | { kind: "problem"; problem: Problem };

export async function persist(save: Save): Promise<string> {
  const sb = createAdminClient();
  if (save.kind === "supply" || save.kind === "activity")
    for (const p of save.products) fail("Saving product", (await sb.from("products").upsert(fromProduct(p))).error);
  if (save.kind === "supply") {
    fail("Saving purchase", (await sb.from("purchases").insert(save.purchases.map(fromPurchase))).error);
    return `p:${save.purchases[0]?.groupId}`;
  }
  if (save.kind === "activity") {
    fail("Saving record", (await sb.from("activities").insert(fromActivity(save.activity))).error);
    return `a:${save.activity.id}`;
  }
  if (save.kind === "reading") {
    fail("Saving reading", (await sb.from("drip_readings").insert(fromReading(save.reading))).error);
    return `r:${save.reading.id}`;
  }
  fail("Saving problem", (await sb.from("problems").insert(fromProblem(save.problem))).error);
  return `m:${save.problem.id}`;
}

// Undo by token. Products created along the way are kept (they may be used again).
export async function undo(token: string) {
  const sb = createAdminClient();
  const [kind, id] = [token.slice(0, 1), token.slice(2)];
  if (kind === "p") fail("Deleting purchase", (await sb.from("purchases").delete().eq("group_id", id)).error);
  else if (kind === "a") fail("Deleting record", (await sb.from("activities").delete().eq("id", id)).error);
  else if (kind === "r") fail("Deleting reading", (await sb.from("drip_readings").delete().eq("id", id)).error);
  else if (kind === "m") {
    const { data } = await sb.from("problems").select("photos").eq("id", id).maybeSingle();
    fail("Deleting problem", (await sb.from("problems").delete().eq("id", id)).error);
    await removePhotos(((data?.photos as { id: string }[]) ?? []).map((p) => p.id));
  }
}

// ── Photos sent to the bot ────────────────────────────────────────────────

export async function uploadPhoto(bytes: Uint8Array): Promise<string> {
  const id = randomUUID();
  const { error } = await createAdminClient().storage.from("photos").upload(`${id}.jpg`, bytes, { contentType: "image/jpeg", upsert: false });
  fail("Uploading photo", error);
  return id;
}

export async function removePhotos(ids: string[]) {
  if (ids.length) await createAdminClient().storage.from("photos").remove(ids.map((id) => `${id}.jpg`));
}
