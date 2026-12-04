"use client";

import Link from "next/link";
import { useState } from "react";
import { saveReading } from "@/app/actions";
import { average, sampleText } from "@/lib/describe";
import { MAX_BAGS, PERIOD_LABEL, PERIOD_MALAY, periodOfTime } from "@/lib/labels";
import type { Reading, ReadingKind } from "@/lib/types";
import { FormError, FormField, Input, Section, Segmented, SubmitButton, Textarea, useFormAction } from "./form-ui";

// Daily drip (time, EC, pH, minutes, litres, remark) or polybag (morning / evening,
// EC and pH of up to 5 polybags, remark).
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
        {kind === "drip" ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              <FormField label="EC" hint="e.g. 1.8" error={err("ec")}>
                <Input name="ec" inputMode="decimal" defaultValue={reading?.ec} error={err("ec")} />
              </FormField>
              <FormField label="pH" hint="e.g. 6.0" error={err("ph")}>
                <Input name="ph" inputMode="decimal" defaultValue={reading?.ph} error={err("ph")} />
              </FormField>
              <FormField label="How many minutes" hint="e.g. 30" error={err("minutes")}>
                <Input name="minutes" inputMode="decimal" defaultValue={reading?.minutes} error={err("minutes")} />
              </FormField>
              <FormField label="Litres" hint="e.g. 500" error={err("litres")}>
                <Input name="litres" inputMode="decimal" defaultValue={reading?.litres} error={err("litres")} />
              </FormField>
            </div>
          </>
        ) : (
          <PolybagRows reading={reading} err={err} />
        )}
        <FormField label="Remark" hint="Optional" error={err("notes")}>
          <Textarea name="notes" defaultValue={reading?.notes} className="min-h-20" error={err("notes")} />
        </FormField>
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

// One EC + pH row per polybag; the average is what the charts use.
function PolybagRows({ reading, err }: { reading?: Reading; err: (name: string) => string | undefined }) {
  // Older single readings have no samples: show their EC / pH as polybag 1.
  const start = reading?.samples?.length ? reading.samples : reading ? [{ ec: reading.ec, ph: reading.ph }] : [{}];
  const [rows, setRows] = useState(() => start.map((s) => ({ ec: s.ec !== undefined ? String(s.ec) : "", ph: s.ph !== undefined ? String(s.ph) : "" })));
  const count = rows.length;
  const setCount = (n: number) => setRows((list) => Array.from({ length: n }, (_, i) => list[i] ?? { ec: "", ph: "" }));
  const toNum = (v: string) => (v.trim() && Number.isFinite(Number(v.replace(",", "."))) ? Number(v.replace(",", ".")) : undefined);
  const avg = { ec: average(rows.map((r) => toNum(r.ec))), ph: average(rows.map((r) => toNum(r.ph))) };

  return (
    <div className="space-y-3">
      <div>
        <p className="mb-1.5 text-sm font-medium text-ink-2">How many polybags</p>
        <Segmented
          name="bags"
          value={String(count)}
          onChange={(v) => setCount(Number(v))}
          options={Array.from({ length: MAX_BAGS }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))}
        />
      </div>
      {rows.map((r, i) => (
        <div key={i} className="grid grid-cols-[5.5rem_1fr_1fr] items-center gap-3">
          <span className="text-[15px] font-medium text-ink-2">Polybag {i + 1}</span>
          <Input
            name={`ec${i + 1}`}
            aria-label={`Polybag ${i + 1} EC`}
            placeholder="EC"
            inputMode="decimal"
            value={r.ec}
            onChange={(e) => setRows((list) => list.map((x, k) => (k === i ? { ...x, ec: e.target.value } : x)))}
            error={err(`ec${i + 1}`)}
          />
          <Input
            name={`ph${i + 1}`}
            aria-label={`Polybag ${i + 1} pH`}
            placeholder="pH"
            inputMode="decimal"
            value={r.ph}
            onChange={(e) => setRows((list) => list.map((x, k) => (k === i ? { ...x, ph: e.target.value } : x)))}
            error={err(`ph${i + 1}`)}
          />
        </div>
      ))}
      {count > 1 && (avg.ec !== undefined || avg.ph !== undefined) && <p className="text-sm text-muted">Average: {sampleText(avg)}</p>}
    </div>
  );
}
