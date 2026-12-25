"use client";

import { useId, type ComponentProps, type ReactElement, type ReactNode } from "react";
import { cloneElement } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";

/** A label, its control, a hint and what is wrong with it, tied together for screen readers. */
export function Field({ label, hint, error, children, optional = false, className = "" }: { label: string; hint?: ReactNode; error?: string; children: ReactElement<{ id?: string; "aria-describedby"?: string; "aria-invalid"?: boolean }>; optional?: boolean; className?: string }) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className={cn("min-w-0", className)}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">{label}{optional && <span className="font-normal text-ink-3"> (optional)</span>}</label>
      {cloneElement(children, { id, "aria-describedby": note ? `${id}-note` : undefined, "aria-invalid": error ? true : undefined })}
      {note && <p id={`${id}-note`} className={`mt-1.5 text-[13px] leading-snug ${error ? "text-err" : "text-ink-3"}`}>{note}</p>}
    </div>
  );
}
export const Input = ({ className, ...p }: ComponentProps<"input">) => <input className={cn("field", className)} {...p} />;
export const Area = ({ className, ...p }: ComponentProps<"textarea">) => <textarea className={cn("field", className)} {...p} />;
export function Select({ className, children, ...p }: ComponentProps<"select">) {
  return (
    <span className="relative block">
      <select className={cn("field", className)} {...p}>{children}</select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
    </span>
  );
}
export function Seg<V extends string>({ label, value, options, onChange }: { label: string; value: V; options: readonly (readonly [V, string])[]; onChange: (v: V) => void }) {
  return (
    <div className="seg max-w-full overflow-x-auto" role="group" aria-label={label}>
      {options.map(([v, text]) => <button key={v} type="button" className="whitespace-nowrap" aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>)}
    </div>
  );
}
export const FormError = ({ children }: { children?: ReactNode }) => (children ? <p role="alert" className="rounded-xl bg-err-bg px-3.5 py-2.5 text-sm text-err">{children}</p> : null);
