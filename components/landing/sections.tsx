// Landing sections with no state: rendered at build time, so they add no JavaScript.
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, ArrowUpRight, Camera, ChevronDown, Columns3, GitFork, Lock } from "lucide-react";
import { REPO } from "@/lib/site";
import { Art, type ArtKind } from "../art";
import { Mark } from "../mark";

const H2 = "font-display text-3xl font-semibold tracking-[-0.03em] md:text-5xl";

const STEPS: { icon: typeof Camera; art: ArtKind; title: string; text: string }[] = [
  { icon: Camera, art: "dawn", title: "Prepare one machine", text: "Start from any container image, run your setup, and NIVRA captures the machine's memory and disk at that moment." },
  { icon: GitFork, art: "halftone", title: "Fork it for every idea", text: "Each branch gets a machine of its own that carries on from that moment, with a private disk and network." },
  { icon: Columns3, art: "ascii", title: "Compare what came back", text: "Logs, patches, tests and measured times, side by side. Keep the winner's machine, or start again from the same point." },
];
export function HowItWorks() {
  return (
    <section id="how" className="border-t border-line" aria-labelledby="how-h">
      <div className="mx-auto max-w-[1200px] px-5 py-20 md:py-24">
        <h2 id="how-h" className={H2}>How it works</h2>
        <ol className="mt-12 grid gap-10 md:grid-cols-3 md:gap-8">
          {STEPS.map((s) => <li key={s.title}><Art kind={s.art} mark={false} className="mb-6 grid h-40 place-items-center rounded-2xl"><s.icon className="size-11 text-white drop-shadow-[0_2px_12px_rgb(0_0_0/0.5)]" strokeWidth={1.4} aria-hidden /></Art><h3 className="font-display text-xl font-semibold leading-snug tracking-tight">{s.title}</h3><p className="mt-2 text-[15px] leading-relaxed text-ink-2">{s.text}</p></li>)}
        </ol>
      </div>
    </section>
  );
}

const Lines = ({ rows }: { rows: [string, string][] }) => <dl className="divide-y divide-line text-[13px]">{rows.map(([k, v]) => <div key={k} className="flex justify-between gap-4 py-2"><dt className="text-ink-3">{k}</dt><dd className="text-right">{v}</dd></div>)}</dl>;
const Pills = ({ items }: { items: string[] }) => <ul className="flex flex-wrap gap-2 text-[13px]">{items.map((t) => <li key={t} className="rounded-full border border-line-2 px-3 py-1">{t}</li>)}</ul>;

const FEATURES: { title: string; line: string; href: string; visual: ReactNode; wide?: boolean }[] = [
  { title: "Any agent, or none", wide: true, line: "Run a shell command, your own agent's command line, or a model you connect. NIVRA hands over the task and collects the work.", href: "/docs#agents", visual: <Pills items={["A shell command", "Your own agent", "Anthropic models", "OpenAI-compatible models", "The built-in demo engineer"]} /> },
  { title: "Checkpoints", line: "Return to any kept moment, or fork it again.", href: "/docs#checkpoints", visual: <Lines rows={[["Memory", "Kept"], ["Disk", "Kept"], ["Running processes", "Kept"], ["Outside services", "Not included"]]} /> },
  { title: "Survives restarts", line: "Work is kept in PostgreSQL. If a worker stops, the next one carries on.", href: "/docs#lifecycle", visual: <Lines rows={[["Worker stops", "Another takes over"], ["Machine is lost", "The branch starts again"], ["Something left behind", "Found and removed"]]} /> },
  { title: "Closed by default", wide: true, line: "Machines can't reach the internet until you allow it. Keys for Virtax and for models stay on the server and never enter a machine.", href: "/docs#security", visual: <p className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface-2 px-4 py-3 font-mono text-[13px]"><Lock className="size-4" aria-hidden />allow 203.0.113.0/24 tcp 443, deny the rest</p> },
];
export function Features() {
  return (
    <section id="features" className="border-t border-line" aria-labelledby="features-h">
      <div className="mx-auto max-w-[1200px] px-5 py-20 md:py-24">
        <h2 id="features-h" className={H2}>Built for work you want to try more than one way</h2>
        <ul className="mt-10 grid gap-3 md:grid-cols-3">
          {FEATURES.map((f) => <li key={f.title} className={`card flex flex-col justify-between gap-8 p-6 ${f.wide ? "md:col-span-2" : ""}`}><div><h3 className="font-display text-lg font-semibold tracking-tight">{f.title}</h3><p className="mt-1 max-w-lg text-[15px] leading-relaxed text-ink-2">{f.line}</p></div>{f.visual}<Link href={f.href} className="inline-flex min-h-8 items-center gap-1 self-start text-sm text-ink-2 hover:text-ink">Read more<span className="sr-only"> about {f.title}</span><ArrowUpRight className="size-3.5" aria-hidden /></Link></li>)}
        </ul>
      </div>
    </section>
  );
}

const SNIPPET = `import { Nivra } from "@nivra/sdk";

const nivra = new Nivra({ url, apiKey });

const run = await nivra.executions.submit({
  project_id,
  name: "Fix the flaky test",
  source: { template_id },
  branches: [
    { name: "Retry logic", agent: { kind: "command", command: "./fix-a.sh" } },
    { name: "Fix the race", agent: { kind: "command", command: "./fix-b.sh" } },
  ],
});

const done = await nivra.executions.wait(run.id);`;
export function Developers() {
  return (
    <section id="developers" className="border-t border-line" aria-labelledby="dev-h">
      <div className="mx-auto grid max-w-[1200px] items-center gap-10 px-5 py-20 md:py-24 lg:grid-cols-[0.8fr_1.2fr]">
        <div>
          <h2 id="dev-h" className={H2}>Drive it from code</h2>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-ink-2">A REST API, a typed client and a command line, all doing the same things. This website uses the same client.</p>
          <div className="mt-6 flex flex-wrap gap-x-6 text-sm"><Link href="/docs#api" className="inline-flex min-h-11 items-center underline underline-offset-4">API and SDK docs</Link><a href={REPO} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 underline underline-offset-4">Source on GitHub <ArrowUpRight className="size-3.5" aria-hidden /></a></div>
        </div>
        <figure className="card min-w-0 overflow-hidden"><figcaption className="border-b border-line px-5 py-3 font-mono text-xs text-ink-3">two-ideas.ts</figcaption><pre tabIndex={0} className="overflow-x-auto px-5 py-5 font-mono text-[13px] leading-6"><code>{SNIPPET}</code></pre></figure>
      </div>
    </section>
  );
}

const FAQ: [string, string][] = [
  ["What is a fork, exactly?", "A new machine that starts from another machine's memory, processors and disk at one instant. Programs that were running are still running in the fork. After that the two share nothing they can change: what one writes, the other never sees."],
  ["Is this a container or a virtual machine?", "A virtual machine with its own Linux kernel, made by Virtax. You describe it with an ordinary container image."],
  ["Will running it again give the same answer?", "You get the same machine back: the same memory, disk, processes and settings. What the work does next can still differ, because the clock moves on, and network services and models don't always answer the same."],
  ["What do I need to run it?", "A Virtax cluster, PostgreSQL and Node.js. The cluster needs a Linux machine with KVM."],
  ["Does the demo use a paid model?", "No. The four demo engineers are small rule-based programs that edit a sample app, run its tests and measure the result inside their machines."],
];
export function Questions() {
  return (
    <section id="questions" className="border-t border-line" aria-labelledby="q-h">
      <div className="mx-auto grid max-w-[1200px] gap-10 px-5 py-20 md:py-24 lg:grid-cols-[0.8fr_1.2fr]">
        <h2 id="q-h" className={H2}>Questions</h2>
        <div className="divide-y divide-line border-y border-line">
          {FAQ.map(([q, a]) => <details key={q} className="group"><summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 text-left text-base font-medium [&::-webkit-details-marker]:hidden">{q}<ChevronDown className="size-4 shrink-0 text-ink-3 transition-transform group-open:rotate-180" aria-hidden /></summary><p className="pb-5 pr-8 text-[15px] leading-relaxed text-ink-2">{a}</p></details>)}
        </div>
      </div>
    </section>
  );
}

export function FinalCta() {
  return (
    <section className="border-t border-line">
      <div className="mx-auto max-w-[1200px] px-5 py-16 md:py-20">
        <Art kind="dawn" mark={false} className="rounded-[32px] px-6 pb-36 pt-20 text-center md:pb-44 md:pt-24">
          <Mark className="mx-auto size-12 text-white" />
          <h2 className="mx-auto mt-8 max-w-2xl font-display text-4xl font-semibold tracking-[-0.03em] text-white md:text-6xl">Try every idea at once.</h2>
          <div className="mt-8 flex justify-center"><Link href="/signup" className="inline-flex h-12 items-center gap-2 rounded-full bg-white px-6 text-[15px] font-semibold text-black transition-colors hover:bg-white/90">Create an account <ArrowRight className="size-4" aria-hidden /></Link></div>
        </Art>
      </div>
    </section>
  );
}
