import type { Metadata } from "next";
import { Suspense } from "react";
import { ReadingForm } from "@/components/reading-form";
import { PageHeader, PageSkeleton } from "@/components/ui";
import { getToday } from "@/lib/data";
import { nowTime } from "@/lib/dates";
import { ENTRY_META } from "@/lib/entry-meta";
import { oneOf, param } from "@/lib/params";

export const metadata: Metadata = { title: "New reading" };

export default function NewReadingPage(props: PageProps<"/log/reading">) {
  return (
    <div className="mx-auto max-w-2xl">
      <Suspense fallback={<PageSkeleton />}>
        <NewReading searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function NewReading({ searchParams }: { searchParams: PageProps<"/log/reading">["searchParams"] }) {
  const kind = oneOf(param(await searchParams, "kind"), ["drip", "polybag"] as const) ?? "drip";
  const meta = ENTRY_META[kind];
  return (
    <>
      <PageHeader title={meta.label} subtitle={meta.malay} />
      <ReadingForm key={kind} kind={kind} defaults={{ date: await getToday(), time: nowTime() }} cancelHref="/log" />
    </>
  );
}
