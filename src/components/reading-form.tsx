"use client";

import Link from "next/link";
import { saveReading } from "@/app/actions";
import { PERIOD_LABEL, PERIOD_MALAY, periodOfTime } from "@/lib/labels";
import type { Reading, ReadingKind } from "@/lib/types";
import { FormError, FormField, Input, Section, Segmented, SubmitButton, useFormAction } from "./form-ui";

// Daily drip (litres, EC, pH of the water to the plants) or polybag (EC, pH, morning / evening).
export function ReadingForm({
  kind,
  reading,
  defaults,
  cancelHref,
}: {
  kind: ReadingKind;
  reading?: Reading;
  defaults: { date: string; time: string };
  cancelHref: string;
}) {
  const { state, onSubmit, onInput, err, pending } = useFormAction(saveReading);
  const date = reading ? reading.occurredAt.slice(0, 10) : defaults.date;
  const time = reading ? reading.occurredAt.slice(11, 16) : defaults.time;
  return (
    <form onSubmit={onSubmit} onInput={onInput} className="space-y-4" noValidate>
      {reading && <input type="hidden" name="id" value={reading.id} />}
      <input type="hidden" name="kind" value={kind} />
      <FormError state={state} />
      <Section title="When">
        <div className="grid grid-cols-2 gap-3">
          <FormField label="Date" error={err("date")}>
            <Input type="date" name="date" defaultValue={date} error={err("date")} />
          </FormField>
          <FormField label="Time" error={err("time")}>
            <Input type="time" name="time" defaultValue={time} error={err("time")} />
          </FormField>
        </div>
        {kind === "polybag" && (
          <Segmented
            name="period"
            defaultValue={reading?.period ?? periodOfTime(time)}
            options={(["morning", "evening"] as const).map((p) => ({ value: p, label: `${PERIOD_LABEL[p]} · ${PERIOD_MALAY[p]}` }))}
          />
        )}
      </Section>
      <Section title={kind === "drip" ? "Water to the plants" : "Reading at the polybag"}>
        <div className={kind === "drip" ? "grid grid-cols-3 gap-3" : "grid grid-cols-2 gap-3"}>
          {kind === "drip" && (
            <FormField label="Litres" hint="e.g. 500" error={err("litres")}>
              <Input name="litres" inputMode="decimal" defaultValue={reading?.litres} error={err("litres")} />
            </FormField>
          )}
          <FormField label="EC" hint="e.g. 1.8" error={err("ec")}>
            <Input name="ec" inputMode="decimal" defaultValue={reading?.ec} error={err("ec")} />
          </FormField>
          <FormField label="pH" hint="e.g. 6.0" error={err("ph")}>
            <Input name="ph" inputMode="decimal" defaultValue={reading?.ph} error={err("ph")} />
          </FormField>
        </div>
        {err("reading") && <p className="text-sm text-problem">{err("reading")}</p>}
      </Section>
      <div className="flex items-center gap-3">
        <SubmitButton pending={pending}>{reading ? "Save changes" : "Save reading"}</SubmitButton>
        <Link href={cancelHref} className="inline-flex h-12 items-center px-4 text-base text-ink-2">
          Cancel
        </Link>
      </div>
    </form>
  );
}
