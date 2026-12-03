"use client";

import Link from "next/link";
import { saveProblem } from "@/app/actions";
import type { Problem } from "@/lib/types";
import { FormError, FormField, Input, Section, SubmitButton, Textarea, useFormAction } from "./form-ui";
import { PhotoPicker } from "./photo-picker";

// A problem is a photo, what's wrong, and the solution.
export function ProblemForm({ problem, today, cancelHref }: { problem?: Problem; today: string; cancelHref: string }) {
  const { state, onSubmit, onInput, err, pending } = useFormAction(saveProblem);
  return (
    <form onSubmit={onSubmit} onInput={onInput} className="space-y-4" noValidate>
      {problem && <input type="hidden" name="id" value={problem.id} />}
      <FormError state={state} />
      <Section title="Photo">
        <PhotoPicker existing={problem?.photos} error={err("photos")} />
      </Section>
      <Section title="The problem">
        <FormField label="What's wrong? (Masalah)" hint="e.g. Daun kerinting, buah reput" error={err("title")}>
          <Textarea name="title" defaultValue={problem?.title} className="min-h-20" error={err("title")} />
        </FormField>
        <FormField label="Solution (Penyelesaian)" hint="What was done, or what to do. Shows up next time the same problem happens." error={err("solution")}>
          <Textarea name="solution" defaultValue={problem?.solution} error={err("solution")} />
        </FormField>
        <FormField label="Date" error={err("foundOn")}>
          <Input type="date" name="foundOn" defaultValue={problem?.foundOn ?? today} error={err("foundOn")} />
        </FormField>
      </Section>
      <div className="flex items-center gap-3 pt-1">
        <SubmitButton pending={pending} className="flex-1 sm:flex-none">
          {problem ? "Save changes" : "Save problem"}
        </SubmitButton>
        <Link href={cancelHref} className="inline-flex h-12 items-center rounded-xl px-5 text-base text-ink-2 hover:bg-surface-2">
          Cancel
        </Link>
      </div>
    </form>
  );
}
