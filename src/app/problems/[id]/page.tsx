import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, History, Lightbulb, Pencil } from "lucide-react";
import { PhotoGallery } from "@/components/photo-tile";
import { ButtonLink, Card, PageSkeleton, RawMessage, SectionTitle } from "@/components/ui";
import { getProblem, getSimilarProblems, getToday } from "@/lib/data";
import { formatFull, formatLong, relativeDay } from "@/lib/dates";

export default function ProblemPage(props: PageProps<"/problems/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ProblemDetail params={props.params} />
    </Suspense>
  );
}

async function ProblemDetail({ params }: { params: PageProps<"/problems/[id]">["params"] }) {
  const { id } = await params;
  const problem = await getProblem(id);
  if (!problem) notFound();
  const [today, similar] = await Promise.all([getToday(), getSimilarProblems(problem)]);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex items-center justify-between">
        <Link href="/problems" className="inline-flex items-center gap-1.5 text-sm text-ink-2 hover:text-ink">
          <ArrowLeft className="size-4" /> Problems
        </Link>
        <ButtonLink href={`/problems/${problem.id}/edit`} variant="secondary">
          <Pencil className="size-4" /> Edit
        </ButtonLink>
      </div>

      <header>
        <p className="text-sm font-medium text-problem">Problem · Masalah</p>
        <h1 className="mt-1 whitespace-pre-line text-2xl font-semibold tracking-tight">{problem.title}</h1>
        <p className="mt-1 text-[15px] text-ink-2">
          {formatFull(problem.foundOn)} ({relativeDay(problem.foundOn, today).toLowerCase()})
        </p>
      </header>

      <PhotoGallery photos={problem.photos} />

      <Card className="p-5">
        <p className="flex items-center gap-2 text-sm font-medium text-ink-2">
          <Lightbulb className="size-4 text-warn" /> Solution · Penyelesaian
        </p>
        {problem.solution ? (
          <p className="mt-2 whitespace-pre-line text-[16px] leading-relaxed">{problem.solution}</p>
        ) : (
          <p className="mt-2 text-[15px] text-muted">
            Not written yet. <Link href={`/problems/${problem.id}/edit`} className="text-accent underline">Add the solution</Link>
          </p>
        )}
      </Card>

      {problem.rawMessage && <RawMessage text={problem.rawMessage} />}

      <section>
        <SectionTitle>
          <span className="flex items-center gap-2">
            <History className="size-4 text-muted" /> Seen before?
          </span>
        </SectionTitle>
        {similar.length === 0 ? (
          <p className="text-[15px] text-muted">Nothing similar logged yet.</p>
        ) : (
          <Card>
            <ul className="divide-y divide-line">
              {similar.map((p) => (
                <li key={p.id}>
                  <Link href={`/problems/${p.id}`} className="block px-4 py-3 hover:bg-surface-2">
                    <p className="text-[15px] font-medium">{p.title}</p>
                    <p className="text-sm text-muted">{formatLong(p.foundOn)}</p>
                    {p.solution && <p className="mt-1 text-sm text-ink-2">💡 {p.solution}</p>}
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </section>
    </div>
  );
}
