import type { Category, Period, RecordKind } from "./types";

// Plain labels with no icon imports, so the Telegram bot can share them with
// the dashboard (entry-meta.ts adds the icons).

export const CATEGORIES: Category[] = ["racun", "foliar", "baja_tambahan", "baja_ab"];

export const CATEGORY_LABEL: Record<Category, string> = {
  racun: "Racun Serangga",
  foliar: "Foliar",
  baja_tambahan: "Baja Tambahan",
  baja_ab: "Baja AB",
};

export const CATEGORY_NOTE: Record<Category, string> = {
  racun: "Pesticide, sprayed",
  foliar: "Leaf feed, sprayed with the racun",
  baja_tambahan: "Extra fertilizer, mixed into Baja A",
  baja_ab: "Bought in sets: A 14 kg + B 14 kg",
};

// Units a product can be measured in (Baja AB is always counted in sets).
export const UNITS = ["ml", "L", "g", "kg"] as const;

// 1 set of Baja AB = one 14 kg bag of A + one 14 kg bag of B.
export const AB_SET_KG = 14;

// Stock AB tanks are normally 140 L of water each.
// Polybags on the farm: the spray form starts with this until a spray records another number.
export const TOTAL_POLYBAGS = 4488;
// Polybags measured in one polybag check, at most.
export const MAX_BAGS = 5;
export const STOCK_TANK_L = 140;

export const RECORD_LABEL: Record<RecordKind, string> = {
  supply: "Main Supplies",
  stock_ab: "Stock AB",
  drip: "Daily drip",
  polybag: "Polybag",
  spray: "Racun + Foliar",
  problem: "Problem",
};

export const RECORD_MALAY: Record<RecordKind, string> = {
  supply: "Beli barang",
  stock_ab: "Bancuh stok A & B",
  drip: "Titisan harian",
  polybag: "Pagi / petang",
  spray: "Sembur",
  problem: "Masalah",
};

export const PERIOD_LABEL: Record<Period, string> = { morning: "Morning", evening: "Evening" };
export const PERIOD_MALAY: Record<Period, string> = { morning: "Pagi", evening: "Petang" };

// Morning is before noon, farm time.
export const periodOfTime = (hhmm: string): Period => (Number(hhmm.slice(0, 2)) < 12 ? "morning" : "evening");
