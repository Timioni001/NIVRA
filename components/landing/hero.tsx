"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, CircleCheck } from "lucide-react";
import { ms, number } from "@/lib/format";
import { recorded, recordedOn } from "@/lib/recorded";
import { Art } from "../art";

/** The signature element: one point, four machines, and what each came back with. Every figure is from a run that happened. */
function RunCard() {
  const [on, setOn] = useState(0);
  const b = recorded.branches[on]!;
  const f = b.focus;
  return (
    <figure className="card relative overflow-hidden p-5 text-ink md:p-6" aria-label="A recorded execution">
      <p className="text-[15px] font-medium">{recorded.name}</p>
      <p className="mt-0.5 text-[13px] text-ink-3">{recorded.branches.length} machines forked from {recorded.source}</p>
      <div className="mt-5 grid grid-cols-[56px_1fr]">
        <svg viewBox="0 0 56 224" className="h-56 w-14" fill="none" aria-hidden>
          <circle cx="5" cy="112" r="5" fill="var(--color-ink)" />
          {recorded.branches.map((x, i) => { const y = 28 + i * 56; return <path key={x.label} d={`M5 112 C 34 112, 18 ${y}, 56 ${y}`} stroke={i === on ? "var(--color-ink)" : "var(--color-line-2)"} strokeWidth={i === on ? 2 : 1.5} />; })}
        </svg>
        <div role="group" aria-label="Branches" className="grid h-56 grid-rows-4 gap-2">
          {recorded.branches.map((x, i) => (
            <button key={x.label} type="button" aria-pressed={i === on} onClick={() => setOn(i)} className={`flex min-w-0 items-center gap-3 rounded-xl border px-3 text-left transition-colors ${i === on ? "border-ink bg-surface-2" : "border-line hover:border-line-2"}`}>
              <span className="w-5 font-display text-xl font-semibold">{x.label}</span><span className="min-w-0 flex-1 truncate text-sm">{x.name}</span>
              <span className="inline-flex shrink-0 items-center gap-1 text-[13px] text-ok"><CircleCheck className="size-3.5" aria-hidden />{x.tests.passed}/{x.tests.total}<span className="sr-only"> tests pass</span></span>
            </button>
          ))}
        </div>
      </div>
      <div className="mt-5 border-t border-line pt-4" aria-live="polite">
        <p className="text-[13px] text-ink-3">{f.name}{f.unit ? `, ${f.unit}` : ""}</p>
        <p className="mt-1 flex flex-wrap items-baseline gap-x-3 font-display font-semibold tracking-tight"><span className="text-2xl text-ink-3 line-through decoration-1">{number(f.before)}</span><span className="text-5xl tracking-[-0.04em]">{number(f.after)}</span></p>
        <p className="mt-3 text-[13px] text-ink-3">Forked in {ms(b.fork_ms)}, worked for {ms(b.run_ms)}</p>
      </div>
    </figure>
  );
}

export function Hero() {
  return (
    <section className="mx-auto grid max-w-[1200px] items-center gap-12 px-5 pb-16 pt-14 md:pt-20 lg:grid-cols-[1.1fr_0.9fr] lg:pb-24">
      <div>
        <h1 className="font-display text-5xl font-semibold leading-[1.02] tracking-[-0.04em] md:text-7xl">Fork compute. Multiply intelligence.</h1>
        <p className="mt-6 max-w-xl text-lg leading-relaxed text-ink-2">Set up one Linux machine. Fork it while it runs, memory and all, and let every coding agent try its own idea in its own copy.</p>
        <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3"><Link href="/signup" className="pill-ink h-12 px-6 text-[15px]">Create an account <ArrowRight className="size-4" aria-hidden /></Link><a href="#how" className="link-underline inline-flex min-h-11 items-center text-[15px] font-medium text-ink-2 hover:text-ink">How it works</a></div>
      </div>
      <div>
        <Art kind="dawn" mark={false} className="rounded-[34px] p-2.5 pb-10 md:p-3.5 md:pb-14"><RunCard /></Art>
        <p className="mt-4 px-2 text-[13px] leading-relaxed text-ink-3">A real run, recorded on {recordedOn} on {recorded.where}. Emulation makes every time here longer than on real hardware.</p>
      </div>
    </section>
  );
}
