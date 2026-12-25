"use client";

import { useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { Dialog as D } from "radix-ui";
import { useAct } from "@/lib/api";

/** A sheet from the bottom on a phone, a centred panel on anything wider. */
export function Dialog({ trigger, title, description, open, onOpenChange, children }: { trigger?: ReactNode; title: string; description?: ReactNode; open: boolean; onOpenChange: (open: boolean) => void; children: ReactNode }) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      {trigger && <D.Trigger asChild>{trigger}</D.Trigger>}
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-black/60 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <D.Content {...(description ? {} : { "aria-describedby": undefined })}
          className="fixed inset-x-0 bottom-0 z-50 max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-[22px] border border-line bg-surface p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[0_12px_40px_rgb(0_0_0/0.3)] outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0 sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-[calc(100%-2rem)] sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[22px]">
          <D.Title className="pr-10 font-display text-xl font-semibold tracking-tight">{title}</D.Title>
          {description && <D.Description className="mt-2 text-sm leading-relaxed text-ink-2">{description}</D.Description>}
          <div className="mt-5">{children}</div>
          <D.Close className="absolute right-3 top-3 grid size-11 place-items-center rounded-full text-ink-2 hover:bg-surface-3 hover:text-ink" aria-label="Close"><X className="size-4" aria-hidden /></D.Close>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

/** Asks before something that can't be undone. The button repeats what will happen. */
export function Confirm({ trigger, title, children, action, run, done, then }: { trigger: ReactNode; title: string; children: ReactNode; action: string; run: () => Promise<unknown>; done?: string; then?: () => void }) {
  const [open, setOpen] = useState(false);
  const act = useAct(run, { done, then: () => { setOpen(false); then?.(); } });
  return (
    <Dialog trigger={trigger} title={title} description={children} open={open} onOpenChange={setOpen}>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" className="pill-line" onClick={() => setOpen(false)}>Keep it</button>
        <button type="button" className="pill-err" disabled={act.isPending} onClick={() => act.mutate(undefined)}>{act.isPending ? "Working" : action}</button>
      </div>
    </Dialog>
  );
}
