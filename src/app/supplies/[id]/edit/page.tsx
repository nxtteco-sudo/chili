import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { deleteProduct } from "@/app/actions";
import { DeleteButton } from "@/components/form-ui";
import { ProductForm } from "@/components/product-form";
import { PageHeader, PageSkeleton } from "@/components/ui";
import { getProduct, getSupplies } from "@/lib/data";

export const metadata: Metadata = { title: "Edit product" };

export default function EditProductPage(props: PageProps<"/supplies/[id]/edit">) {
  return (
    <div className="mx-auto max-w-2xl">
      <Suspense fallback={<PageSkeleton />}>
        <EditProduct params={props.params} />
      </Suspense>
    </div>
  );
}

async function EditProduct({ params }: { params: PageProps<"/supplies/[id]/edit">["params"] }) {
  const { id } = await params;
  const product = await getProduct(id);
  if (!product) notFound();
  const row = (await getSupplies()).find((u) => u.product.id === id)!;
  const used = row.uses > 0 || row.stock.purchases > 0;
  return (
    <>
      <PageHeader
        title="Edit product"
        subtitle={used ? "Already in records. Waiting-period changes only affect new sprays." : undefined}
        action={!used && <DeleteButton action={deleteProduct} fields={{ id }} confirmText={`Delete ${product.name}?`} />}
      />
      <ProductForm product={product} defaultCategory={product.category} used={used} cancelHref={`/supplies/${id}`} />
    </>
  );
}
