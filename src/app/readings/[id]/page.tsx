import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { deleteReading } from "@/app/actions";
import { DeleteButton } from "@/components/form-ui";
import { ReadingForm } from "@/components/reading-form";
import { PageHeader, PageSkeleton, RawMessage } from "@/components/ui";
import { getReading, getToday } from "@/lib/data";
import { ENTRY_META } from "@/lib/entry-meta";

export const metadata: Metadata = { title: "Edit reading" };

export default function ReadingPage(props: PageProps<"/readings/[id]">) {
  return (
    <div className="mx-auto max-w-2xl">
      <Suspense fallback={<PageSkeleton />}>
        <EditReading params={props.params} />
      </Suspense>
    </div>
  );
}

async function EditReading({ params }: { params: PageProps<"/readings/[id]">["params"] }) {
  const { id } = await params;
  const reading = await getReading(id);
  if (!reading) notFound();
  return (
    <>
      <PageHeader
        title={ENTRY_META[reading.kind].label}
        subtitle={ENTRY_META[reading.kind].malay}
        action={<DeleteButton action={deleteReading} fields={{ id, kind: reading.kind }} confirmText="Delete this reading? This can't be undone." />}
      />
      <div className="space-y-4">
        <ReadingForm kind={reading.kind} reading={reading} defaults={{ date: await getToday(), time: "08:00" }} cancelHref={`/timeline?type=${reading.kind}`} />
        {reading.rawMessage && <RawMessage text={reading.rawMessage} />}
      </div>
    </>
  );
}
