"use client";

import { useState } from "react";
import type { EventRecord } from "@nivra/sdk";
import { exact } from "@/lib/format";

const time = (at: string) => new Date(at).toLocaleTimeString("en-GB");

export function Timeline({ events, first = 8 }: { events: EventRecord[]; first?: number }) {
  const [all, setAll] = useState(false);
  if (!events.length) return <p className="text-[15px] text-ink-2">Nothing has happened yet.</p>;
  return (
    <>
      <ol className="space-y-3 text-sm">
        {(all ? events : events.slice(0, first)).map((e) => <li key={e.id} className="flex gap-4"><time dateTime={e.at} title={exact(e.at)} className="shrink-0 font-mono text-xs leading-5 text-ink-3">{time(e.at)}</time><span className="min-w-0 break-words leading-5 text-ink-2">{e.message}</span></li>)}
      </ol>
      {events.length > first && <button type="button" className="pill-quiet -ml-4 mt-3" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${events.length}`}</button>}
    </>
  );
}
