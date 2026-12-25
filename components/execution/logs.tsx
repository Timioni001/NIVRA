"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Branch, LogLine } from "@nivra/sdk";
import { errorText, nivra } from "@/lib/api";
import { CopyButton } from "../ui/basics";
import { Input } from "../ui/form";

const KEEP = 5000;

export function Logs({ branch }: { branch: Branch }) {
  const [lines, setLines] = useState<LogLine[]>([]);
  const [state, setState] = useState<"live" | "ended" | "cut">("live");
  const [why, setWhy] = useState("");
  const [find, setFind] = useState("");
  const [again, setAgain] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  useEffect(() => {
    const stop = new AbortController();
    let waiting: LogLine[] = [];
    let raf = 0;
    const show = () => { raf = 0; const more = waiting; waiting = []; setLines((l) => [...l, ...more].slice(-KEEP)); };
    (async () => {
      setLines([]); setState("live");
      try {
        for await (const l of nivra.branches.follow(branch.id, 0, stop.signal)) { waiting.push(l); raf ||= requestAnimationFrame(show); }
        setState("ended");
      } catch (error) {
        if (!stop.signal.aborted) { setWhy(errorText(error)); setState("cut"); }
      }
    })();
    return () => { stop.abort(); cancelAnimationFrame(raf); };
  }, [branch.id, again]);

  const seen = useMemo(() => (find ? lines.filter((l) => l.line.toLowerCase().includes(find.toLowerCase())) : lines), [lines, find]);
  useEffect(() => { if (stick.current && box.current) box.current.scrollTop = box.current.scrollHeight; }, [seen]);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Input type="search" aria-label="Find in the log" placeholder="Find in the log" value={find} onChange={(e) => setFind(e.target.value)} className="h-10 max-w-64" />
        <span className="ml-auto text-[13px] text-ink-3" role="status">{state === "live" ? "Live" : state === "ended" ? `${seen.length.toLocaleString("en-US")} lines` : why}</span>
        {state === "cut" && <button type="button" className="pill-line" onClick={() => setAgain((n) => n + 1)}>Reconnect</button>}
        <CopyButton text={seen.map((l) => l.line).join("\n")} label="Copy log" />
      </div>
      <div ref={box} tabIndex={0} role="log" aria-label={`Output of branch ${branch.label}`} aria-live="off" onScroll={(e) => { const t = e.currentTarget; stick.current = t.scrollHeight - t.scrollTop - t.clientHeight < 40; }}
        className="max-h-[min(60dvh,520px)] min-h-48 overflow-auto overscroll-contain rounded-2xl border border-line bg-bg py-3 font-mono text-[13px] leading-6">
        {seen.map((l, i) => (
          <div key={l.seq}>
            {l.attempt > (seen[i - 1]?.attempt ?? 1) && <div className="my-2 border-t border-line px-4 pt-2 text-ink-3">Attempt {l.attempt}</div>}
            <div className={`flex gap-4 px-4 hover:bg-surface-2 ${l.stream === "system" ? "text-ink-3" : l.stream === "stderr" ? "text-ink-2" : ""}`}>
              <span className="w-9 shrink-0 select-none text-right text-ink-3" aria-hidden>{l.seq}</span><span className="min-w-0 whitespace-pre-wrap break-words">{l.line || " "}</span>
            </div>
          </div>
        ))}
        {!seen.length && <p className="px-4 text-ink-3">{find ? "No line matches." : state === "live" ? (branch.started_at ? "Nothing printed yet." : "Output appears here once the branch is running.") : "This branch printed nothing."}</p>}
      </div>
    </div>
  );
}
