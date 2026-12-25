"use client";

import { useState } from "react";
import { ms } from "@/lib/format";
import { recorded } from "@/lib/recorded";
import { Seg } from "../ui/form";

const p = recorded.prepare;
const each = p.machine_ms + p.setup_ms;
const forks = recorded.branches.map((b) => b.fork_ms);
const slowest = Math.max(...forks);

const STEPS = {
  setup: [
    { title: "Boot a machine", value: ms(p.machine_ms), text: "Every agent waits for its own machine to start from nothing." },
    { title: "Set it up", value: ms(p.setup_ms), text: "Copy the code, load the data, run the tests once. The same work every time." },
    { title: "Do that four times", value: ms(each * 4), text: "Machine time spent before any agent has read a line of code." },
    { title: "Hope they match", value: "4 setups", text: "Four machines built one by one can differ, so their results are harder to compare." },
  ],
  fork: [
    { title: "Set up once", value: ms(each), text: "One boot and one setup, however many agents follow." },
    { title: "Capture the point", value: ms(p.capture_ms), text: "Memory, disk and running processes, kept as they are." },
    { title: "Fork four machines", value: ms(slowest), text: "All four at the same time. This is the slowest of them, from start to ready." },
    { title: "Compare fairly", value: "1 origin", text: "Every branch began from the same memory and disk, so what differs is what the agent did." },
  ],
};

export function Problem() {
  const [mode, setMode] = useState<keyof typeof STEPS>("setup");
  return (
    <section className="border-t border-line" aria-labelledby="problem-h">
      <div className="mx-auto max-w-[1200px] px-5 py-20 md:py-24">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <h2 id="problem-h" className="max-w-2xl font-display text-3xl font-semibold tracking-[-0.03em] md:text-5xl">Four agents shouldn&apos;t mean four setups.</h2>
          <Seg label="Show the work" value={mode} onChange={setMode} options={[["setup", "A new machine each"], ["fork", "One machine, forked"]]} />
        </div>
        <ol key={mode} className="relative mt-12 grid animate-in gap-8 duration-300 fade-in-0 motion-reduce:animate-none md:grid-cols-4 md:gap-6" aria-live="polite">
          <span className="absolute bottom-4 left-[15px] top-4 w-px bg-line md:bottom-auto md:left-4 md:right-4 md:top-[15px] md:h-px md:w-auto" aria-hidden />
          {STEPS[mode].map((s, i) => (
            <li key={s.title} className="relative pl-12 md:pl-0">
              <span className={`absolute left-0 top-0 grid size-8 place-items-center rounded-full font-mono text-xs md:relative ${mode === "fork" ? "bg-ink text-bg" : "border border-line-2 bg-bg text-ink-2"}`}>{i + 1}</span>
              <h3 className="text-[15px] font-medium md:mt-5">{s.title}</h3>
              <p className="mt-2 font-display text-3xl font-semibold tracking-tight num lg:text-4xl">{s.value}</p>
              <p className="mt-2 text-sm leading-relaxed text-ink-2">{s.text}</p>
            </li>
          ))}
        </ol>
        <p className="mt-12 border-t border-line pt-6 text-sm text-ink-3">Boot, setup, capture and fork times were measured in the run above. The time for four setups is one setup multiplied by four.</p>
      </div>
    </section>
  );
}
