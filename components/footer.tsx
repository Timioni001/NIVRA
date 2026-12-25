import Link from "next/link";
import type { CSSProperties } from "react";
import { REPO, TAGLINE } from "@/lib/site";
import { Mark } from "./mark";
import { Reveal } from "./reveal";

const COLUMNS: { title: string; links: [string, string][] }[] = [
  { title: "Product", links: [["Overview", "/app"], ["Executions", "/app/executions"], ["Environments", "/app/environments"], ["Templates", "/app/templates"], ["Checkpoints", "/app/checkpoints"]] },
  { title: "Developers", links: [["Docs", "/docs"], ["API", "/docs#api"], ["Command line", "/docs#cli"], ["Security", "/docs#security"]] },
  { title: "Elsewhere", links: [["GitHub", REPO], ["Virtax", "https://virtax.dev"]] },
];
const step = (i: number) => ({ "--i": i }) as CSSProperties;
const LINK = "link-underline inline-flex min-h-8 items-center text-sm text-ink-2 hover:text-ink pointer-coarse:min-h-11";

export function Footer() {
  return (
    <footer className="relative overflow-hidden border-t border-line bg-bg">
      <Reveal className="mx-auto max-w-[1200px] px-5 pt-16">
        <div className="grid grid-cols-2 gap-10 md:grid-cols-[1.4fr_repeat(3,1fr)]">
          <div className="reveal-item col-span-2 md:col-span-1" style={step(0)}><Link href="/" className="inline-flex min-h-11 items-center gap-2" aria-label="NIVRA home"><Mark className="size-7" /><span className="font-display text-[17px] font-semibold tracking-tight">NIVRA</span></Link><p className="mt-3 max-w-xs text-sm leading-relaxed text-ink-2">{TAGLINE} Built on Virtax for the Virtax Holiday Hackathon 2026.</p></div>
          {COLUMNS.map((c, i) => <nav key={c.title} className="reveal-item" style={step(i + 1)} aria-label={c.title}><h2 className="text-sm font-medium">{c.title}</h2><ul className="mt-3">{c.links.map(([label, href]) => <li key={label}>{href.startsWith("http") ? <a href={href} target="_blank" rel="noreferrer" className={LINK}>{label}</a> : <Link href={href} className={LINK}>{label}</Link>}</li>)}</ul></nav>)}
        </div>
      </Reveal>
      <Reveal amount={0.3} className="relative mt-10 h-[clamp(96px,22vw,300px)] select-none overflow-hidden">
        <div aria-hidden className="reveal-word absolute inset-x-0 top-0 text-center font-display text-[clamp(120px,31vw,440px)] font-semibold leading-[0.8] tracking-[-0.06em]">nivra</div>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-bg to-transparent" aria-hidden />
      </Reveal>
    </footer>
  );
}
