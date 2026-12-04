import { getMember } from "@/lib/auth";
import { csvResponse } from "@/lib/csv";
import { getActivities, getProducts, getReadings, getToday } from "@/lib/data";
import { dayKey, formatTime } from "@/lib/dates";
import { itemText, sampleText } from "@/lib/describe";
import { ENTRY_META } from "@/lib/entry-meta";
import { PERIOD_LABEL } from "@/lib/labels";

// Every record in one sheet, oldest first. Columns that don't apply are left empty.
const HEADER = [
  "Date", "Time", "Record",
  "A (kg)", "Water A (L)", "Baja Tambahan in A", "B (kg)", "Water B (L)", "Baja Tambahan in B",
  "Drip litres", "Drip minutes", "Morning / evening", "EC", "pH", "Each polybag",
  "Racun + Foliar mixed", "Water (L)", "Polybags sprayed", "Pest / reason", "Safe to harvest from",
  "Notes", "Original message",
];

export async function GET() {
  if (!(await getMember())) return new Response("Please log in", { status: 401 });
  const [today, activities, readings, products] = await Promise.all([getToday(), getActivities(), getReadings(), getProducts()]);
  const items = (list: Parameters<typeof itemText>[0][]) => list.map((x) => itemText(x, products)).join("; ");

  const rows = [
    ...activities.map((a) => {
      const head = [dayKey(a.occurredAt), formatTime(a.occurredAt), ENTRY_META[a.type].label];
      const tail = [a.notes, a.rawMessage];
      if (a.type === "stock_ab") {
        const t = a.stockAb;
        return { at: a.occurredAt, row: [...head, t.aKg, t.waterL, items(t.extras), t.bKg, t.bWaterL, items(t.extrasB), "", "", "", "", "", "", "", "", "", "", "", ...tail] };
      }
      const s = a.spray;
      return { at: a.occurredAt, row: [...head, "", "", "", "", "", "", "", "", "", "", "", "", items(s.items), s.waterL, s.polybags, s.target, s.safeHarvestOn, ...tail] };
    }),
    ...readings.map((r) => ({
      at: r.occurredAt,
      row: [dayKey(r.occurredAt), formatTime(r.occurredAt), ENTRY_META[r.kind].label, "", "", "", "", "", "", r.litres, r.minutes, r.period ? PERIOD_LABEL[r.period] : "", r.ec, r.ph, (r.samples ?? []).map((x, i) => `${i + 1}: ${sampleText(x)}`).join("; "), "", "", "", "", "", r.notes, r.rawMessage],
    })),
  ].sort((a, z) => a.at.localeCompare(z.at));

  return csvResponse(`kebun-cili-records-${today}.csv`, HEADER, rows.map((r) => r.row));
}
