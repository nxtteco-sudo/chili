import { getMember } from "@/lib/auth";
import { csvResponse } from "@/lib/csv";
import { getProducts, getPurchases, getSupplies, getToday } from "@/lib/data";
import { dayKey } from "@/lib/dates";
import { CATEGORY_LABEL } from "@/lib/labels";

// One row per purchase, plus each product's stock left (repeated, so it can be filtered in Excel).
export async function GET() {
  if (!(await getMember())) return new Response("Please log in", { status: 401 });
  const [today, products, purchases, supplies] = await Promise.all([getToday(), getProducts(), getPurchases(), getSupplies()]);
  const left = (id: string) => {
    const s = supplies.find((x) => x.product.id === id)?.stock;
    if (!s) return "";
    return s.ab ? `A ${s.ab.aLeftKg} kg, B ${s.ab.bLeftKg} kg` : String(Math.round(s.left * 100) / 100);
  };
  const rows = [...purchases].reverse().map((p) => {
    const product = products.find((x) => x.id === p.productId);
    return [dayKey(p.occurredAt), product ? CATEGORY_LABEL[product.category] : "", product?.name, p.quantity, p.unit, left(p.productId), p.rawMessage];
  });
  return csvResponse(`kebun-cili-supplies-${today}.csv`, ["Date bought", "Category", "Product", "Amount", "Unit", "Stock left now", "Original message"], rows);
}
