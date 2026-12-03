import Link from "next/link";
import type { Metadata } from "next";
import { Suspense } from "react";
import { Lightbulb, Plus } from "lucide-react";
import { PhotoTile } from "@/components/photo-tile";
import { SearchForm } from "@/components/search-form";
import { ButtonLink, EmptyState, PageHeader, PageSkeleton } from "@/components/ui";
import { getProblems, getToday } from "@/lib/data";
import { formatLong, relativeDay } from "@/lib/dates";
import { param } from "@/lib/params";

export const metadata: Metadata = { title: "Problems" };

export default function ProblemsPage(props: PageProps<"/problems">) {
  return (
    <>
      <PageHeader
        title="Problems"
        subtitle="Masalah & penyelesaian: what went wrong and dad's solution"
        action={
          <ButtonLink href="/problems/new">
            <Plus className="size-5" /> <span>New problem</span>
          </ButtonLink>
        }
      />
      <Suspense fallback={<PageSkeleton />}>
        <ProblemList searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function ProblemList({ searchParams }: { searchParams: PageProps<"/problems">["searchParams"] }) {
  const q = param(await searchParams, "q");
  const [today, problems] = await Promise.all([getToday(), getProblems({ q })]);

  return (
    <div className="space-y-4">
      <SearchForm action="/problems" q={q} placeholder="Seen before? Search: daun kerinting, buah reput, thrips…" />
      {problems.length === 0 ? (
        <EmptyState>{q ? `No problems match “${q}”.` : "No problems yet. Send a photo to the Telegram bot, or add one here."}</EmptyState>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {problems.map((p) => (
            <li key={p.id}>
              <Link href={`/problems/${p.id}`} className="flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-surface transition-colors hover:bg-surface-2">
                {p.photos[0] && <PhotoTile photo={p.photos[0]} className="aspect-[16/9] rounded-none" />}
                <div className="flex flex-1 flex-col p-4">
                  <h2 className="line-clamp-3 text-[17px] font-semibold leading-snug">{p.title}</h2>
                  <p className="mt-1 text-sm text-ink-2">
                    {formatLong(p.foundOn)} · {relativeDay(p.foundOn, today)}
                  </p>
                  {p.solution ? (
                    <p className="mt-3 flex gap-2 rounded-lg bg-surface-2 p-2.5 text-sm">
                      <Lightbulb className="mt-0.5 size-4 shrink-0 text-warn" />
                      <span className="line-clamp-3">{p.solution}</span>
                    </p>
                  ) : (
                    <p className="mt-3 text-sm text-muted">No solution written yet</p>
                  )}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
