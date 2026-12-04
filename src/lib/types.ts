// How the farm works (dad's own system):
//
// Main Supplies: what was bought, in 4 categories (Racun Serangga, Foliar,
// Baja Tambahan, Baja AB). Baja AB comes in sets: 1 set = A 14 kg + B 14 kg.
//
// Records, his 5 jobs:
//   1. Stock AB: A and B each mixed in a 140 L stock tank; Baja Tambahan can go into A.
//   2. Daily drip: litres, time, EC and pH of the water going to the plants.
//   3. Polybag: EC and pH at the polybag, morning and evening.
//   4. Racun + Foliar: several products mixed with water and sprayed.
//   5. Problem: a photo, what's wrong, and the solution.
//
// No money anywhere.

export type Category = "racun" | "foliar" | "baja_tambahan" | "baja_ab";

export type Product = {
  id: string;
  name: string;
  category: Category;
  unit: string; // ml, L, g, kg; "set" for Baja AB
  activeIngredient?: string;
  phiDays?: number; // racun: days to wait before harvest
  notes?: string;
};

// Something bought (quantity only), stored in the product's own unit.
export type Purchase = {
  id: string;
  productId: string;
  quantity: number;
  unit: string;
  occurredAt: string;
  groupId?: string;
  rawMessage?: string;
};

export type Photo = {
  id: string;
  caption: string;
  url?: string;
};

export type Item = { productId: string; quantity: number; unit: string };

// Racun + Foliar mixed together with water and sprayed.
export type SprayDetails = {
  items: Item[];
  waterL?: number;
  target?: string; // pest or reason
  polybags?: number; // how many polybags were sprayed
  safeHarvestOn: string; // YYYY-MM-DD, from the longest racun waiting period
};

// Stock AB: A and B are each mixed in their own tank of water (usually 140 L).
// This is the concentrated stock, not the water that goes to the drip.
export type StockAbDetails = {
  productId?: string; // the Baja AB product the kg come out of
  aKg: number;
  bKg: number;
  waterL: number; // water in tank A
  bWaterL: number; // water in tank B (older records: same as A)
  extras: Item[]; // Baja Tambahan mixed into A
  extrasB: Item[]; // Baja Tambahan mixed into B
};

export type ActivityType = "spray" | "stock_ab";

type ActivityBase = {
  id: string;
  occurredAt: string; // ISO with +08:00 offset
  notes?: string;
  rawMessage?: string;
  photos: Photo[];
};

export type Activity =
  | (ActivityBase & { type: "spray"; spray: SprayDetails })
  | (ActivityBase & { type: "stock_ab"; stockAb: StockAbDetails });

// Daily drip (litres + EC/pH of the water to the plants) or polybag (EC/pH, morning or evening).
export type ReadingKind = "drip" | "polybag";
export type Period = "morning" | "evening";

// One polybag's reading within a polybag check.
export type Sample = { ec?: number; ph?: number };

export type Reading = {
  id: string;
  kind: ReadingKind;
  occurredAt: string;
  litres?: number;
  minutes?: number; // how long the drip ran (daily drip)
  ec?: number;
  ph?: number;
  period?: Period;
  notes?: string; // remark
  samples?: Sample[]; // polybag: each polybag measured (ec / ph above are their average)
  rawMessage?: string;
};

export type Problem = {
  id: string;
  title: string; // what's wrong
  solution?: string; // what dad did / says to do
  foundOn: string; // YYYY-MM-DD
  photos: Photo[];
  rawMessage?: string;
};

// A photo sent to the old bot that was only logged. New photos become problems.
export type PhotoLog = {
  id: string;
  occurredAt: string;
  photoId: string;
  caption?: string;
};

export type RecordKind = "supply" | "stock_ab" | "drip" | "polybag" | "spray" | "problem";

export type FarmData = {
  today: string; // YYYY-MM-DD in farm timezone
  products: Product[];
  purchases: Purchase[]; // newest first
  activities: Activity[]; // newest first
  readings: Reading[]; // newest first
  problems: Problem[]; // newest first
  photoLogs: PhotoLog[]; // newest first
};
