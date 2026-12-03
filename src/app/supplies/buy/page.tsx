import type { Metadata } from "next";
import { Suspense } from "react";
import { PurchaseForm } from "@/components/product-form";
import { PageHeader, PageSkeleton } from "@/components/ui";
import { getProducts, getToday } from "@/lib/data";
import { param } from "@/lib/params";

export const metadata: Metadata = { title: "Log a purchase" };

export default function BuyPage(props: PageProps<"/supplies/buy">) {
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Main Supplies" subtitle="Beli barang: log what was bought" />
      <Suspense fallback={<PageSkeleton />}>
        <Buy searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function Buy({ searchParams }: { searchParams: PageProps<"/supplies/buy">["searchParams"] }) {
  const productId = param(await searchParams, "product");
  const [today, products] = await Promise.all([getToday(), getProducts()]);
  return <PurchaseForm key={productId ?? ""} products={products} defaultProductId={productId} today={today} cancelHref="/supplies" />;
}
