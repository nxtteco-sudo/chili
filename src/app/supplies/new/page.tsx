import type { Metadata } from "next";
import { Suspense } from "react";
import { ProductForm } from "@/components/product-form";
import { PageHeader, PageSkeleton } from "@/components/ui";
import { CATEGORIES } from "@/lib/labels";
import { oneOf, param } from "@/lib/params";

export const metadata: Metadata = { title: "New product" };

export default function NewProductPage(props: PageProps<"/supplies/new">) {
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="New product" subtitle="Add it once, then it can be picked when logging" />
      <Suspense fallback={<PageSkeleton />}>
        <NewProduct searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function NewProduct({ searchParams }: { searchParams: PageProps<"/supplies/new">["searchParams"] }) {
  const sp = await searchParams;
  const category = oneOf(param(sp, "category"), CATEGORIES) ?? "racun";
  const returnTo = param(sp, "return");
  return (
    <ProductForm
      defaultCategory={category}
      returnTo={returnTo}
      cancelHref={returnTo?.startsWith("/") && !returnTo.startsWith("//") ? returnTo : "/supplies"}
    />
  );
}
