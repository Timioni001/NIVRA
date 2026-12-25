"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeft, Check, CircleAlert, Copy } from "lucide-react";
import { errorText, isMissing } from "@/lib/api";
import { ago, exact } from "@/lib/format";
import { Art, type ArtKind } from "../art";

export function PageHead({ title, children, right, art, back }: { title: ReactNode; children?: ReactNode; right?: ReactNode; art?: ArtKind; back?: { href: string; label: string } }) {
  return (
    <header className="mb-8 flex animate-rise flex-wrap items-end justify-between gap-x-6 gap-y-5">
      <div className="flex min-w-0 max-w-3xl items-start gap-5">
        {art && <Art kind={art} className="hidden size-[88px] shrink-0 rounded-[22px] md:block" />}
        <div className="min-w-0">
          {back && <Link href={back.href} className="-ml-1 mb-2 inline-flex min-h-8 items-center gap-1.5 rounded-full px-1 text-sm text-ink-3 hover:text-ink pointer-coarse:min-h-11"><ArrowLeft className="size-4" aria-hidden />{back.label}</Link>}
          <h1 className="break-words font-display text-[32px] font-semibold leading-tight tracking-[-0.035em] md:text-[44px]">{title}</h1>
          {children && <div className="mt-2.5 text-[15px] leading-relaxed text-ink-2">{children}</div>}
        </div>
      </div>
      {right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
    </header>
  );
}

export function Card({ title, right, children, className = "", flush = false }: { title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={`card min-w-0 ${flush ? "overflow-hidden" : "p-5"} ${className}`}>
      {(title || right) && (
        <header className={`flex flex-wrap items-center justify-between gap-3 ${flush ? "px-5 py-4" : "mb-4"}`}>
          <h2 className="font-display text-lg font-semibold tracking-tight">{title}</h2>
          {right}
        </header>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-[13px] text-ink-3">{label}</div>
      <div className="mt-1 break-words font-display text-xl sm:text-2xl font-semibold tracking-tight num">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-ink-3">{sub}</div>}
    </div>
  );
}

export function Facts({ rows, className = "" }: { rows: [string, ReactNode][]; className?: string }) {
  return (
    <dl className={`divide-y divide-line text-sm ${className}`}>
      {rows.map(([k, v]) => <div key={k} className="flex items-baseline justify-between gap-6 py-2.5"><dt className="shrink-0 text-ink-3">{k}</dt><dd className="min-w-0 break-words text-right">{v}</dd></div>)}
    </dl>
  );
}

export function Empty({ title, children, action, art = "ascii" }: { title: string; children?: ReactNode; action?: ReactNode; art?: ArtKind }) {
  return (
    <div className="card flex flex-col items-center px-6 py-14 text-center">
      <Art kind={art} className="mb-6 size-20 rounded-[20px]" />
      <h2 className="font-display text-xl font-semibold tracking-tight">{title}</h2>
      {children && <p className="mt-2 max-w-md text-[15px] leading-relaxed text-ink-2">{children}</p>}
      {action && <div className="mt-6 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

export function Failure({ error, retry, back }: { error: unknown; retry?: () => void; back?: { href: string; label: string } }) {
  const missing = isMissing(error);
  return (
    <div role="alert" className="card flex flex-col items-center px-6 py-14 text-center">
      <CircleAlert className="mb-4 size-8 text-err" strokeWidth={1.6} aria-hidden />
      <h2 className="font-display text-xl font-semibold tracking-tight">{missing ? "This isn't here" : "This couldn't be loaded"}</h2>
      <p className="mt-2 max-w-md text-[15px] leading-relaxed text-ink-2">{missing ? "It was removed, or it belongs to another organization." : errorText(error)}</p>
      <div className="mt-6 flex gap-2">
        {!missing && retry && <button type="button" className="pill-ink" onClick={retry}>Try again</button>}
        {back && <Link href={back.href} className="pill-line">{back.label}</Link>}
      </div>
    </div>
  );
}

const Bone = ({ className }: { className: string }) => <div className={`animate-pulse bg-surface-3 motion-reduce:animate-none ${className}`} />;
export function RowsLoading({ rows = 5 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading" className="card divide-y divide-line">
      {Array.from({ length: rows }, (_, i) => <div key={i} className="flex items-center gap-6 px-5 py-4"><Bone className="h-4 w-48 max-w-[40%] rounded" /><Bone className="h-4 w-24 rounded" /><Bone className="ml-auto h-6 w-24 rounded-full" /></div>)}
    </div>
  );
}
export function PageLoading() {
  return (
    <div role="status" aria-label="Loading" className="space-y-6">
      <Bone className="h-12 w-80 max-w-full rounded-xl" />
      <Bone className="h-64 rounded-[var(--radius-card)]" />
      <div className="grid gap-4 md:grid-cols-2"><Bone className="h-48 rounded-[var(--radius-card)]" /><Bone className="h-48 rounded-[var(--radius-card)]" /></div>
    </div>
  );
}

/** What went wrong with the thing on this page. */
export function Problem({ children }: { children: ReactNode }) {
  return <div role="alert" className="mb-6 flex gap-3 rounded-2xl bg-err-bg px-4 py-3 text-sm leading-relaxed text-err"><CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /><div className="min-w-0 break-words">{children}</div></div>;
}

/** Ticks once a second while something is running, so elapsed times move. */
export function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

export const Time = ({ at }: { at: string }) => <time dateTime={at} title={exact(at)} suppressHydrationWarning>{ago(at)}</time>;

export function CopyButton({ text, label = "Copy", className = "" }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className={`inline-flex min-h-8 items-center gap-1.5 rounded-full px-2.5 text-xs text-ink-2 transition-colors hover:bg-surface-3 hover:text-ink pointer-coarse:min-h-11 ${className}`}
      onClick={() => void navigator.clipboard.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1600); })}>
      {done ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
      <span aria-live="polite">{done ? "Copied" : label}</span>
    </button>
  );
}
export function Id({ value }: { value: string }) {
  return <span className="inline-flex max-w-full items-center gap-1"><code className="truncate font-mono text-xs text-ink-2">{value}</code><CopyButton text={value} label="Copy" /></span>;
}
export function Code({ text, title }: { text: string; title?: string }) {
  return (
    <figure className="overflow-hidden rounded-2xl border border-line bg-surface-2">
      <figcaption className="flex items-center justify-between border-b border-line py-1.5 pl-4 pr-2 font-mono text-xs text-ink-3"><span>{title}</span><CopyButton text={text} /></figcaption>
      <pre tabIndex={0} className="overflow-x-auto px-4 py-3.5 font-mono text-[13px] leading-6"><code>{text}</code></pre>
    </figure>
  );
}
