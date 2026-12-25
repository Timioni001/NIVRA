"use client";

import { useQuery } from "@/lib/query";
import type { Artifact, Branch } from "@nivra/sdk";
import { nivra } from "@/lib/api";
import { parseDiff } from "@/lib/diff";
import { count } from "@/lib/format";
import { Failure, PageLoading } from "../ui/basics";

const LOOK = { add: "bg-ok-bg text-ink", del: "bg-err-bg text-ink", hunk: "text-ink-3", same: "text-ink-2" };
const SIGN = { add: "+", del: "-", hunk: "", same: " " };

export const useArtifacts = (executionId: string, live: boolean) => useQuery({ queryKey: ["artifacts", "of", executionId], queryFn: async () => (await nivra.artifacts.list({ execution_id: executionId, limit: 100 })).data, refetchInterval: live ? 4000 : false });
/** A finished artifact never changes, so its text is read once. */
const useText = (a: Artifact | undefined) => useQuery({ queryKey: ["artifact-text", a?.id], enabled: Boolean(a), staleTime: Infinity, queryFn: async () => new TextDecoder().decode(await nivra.artifacts.download(a!.id)) });
export const patchOf = (all: Artifact[] | undefined, b: Branch) => all?.find((a) => a.branch_id === b.id && a.attempt === b.attempt && a.kind === "patch");

export function PatchSize({ artifact }: { artifact: Artifact | undefined }) {
  const { data } = useText(artifact);
  if (!artifact) return <>No changes</>;
  if (data === undefined) return <>Loading</>;
  const files = parseDiff(data);
  return <>{count(files.length, "file")}, <span className="text-ok">+{files.reduce((n, f) => n + f.added, 0)}</span> <span className="text-err">-{files.reduce((n, f) => n + f.removed, 0)}</span></>;
}

export function Patch({ artifact, ended }: { artifact: Artifact | undefined; ended: boolean }) {
  const text = useText(artifact);
  if (!artifact) return <p className="py-8 text-[15px] text-ink-2">{ended ? "This branch left the code as it was." : "The patch is collected when the branch finishes."}</p>;
  if (text.error) return <Failure error={text.error} retry={() => void text.refetch()} />;
  if (text.data === undefined) return <PageLoading />;
  return (
    <div className="space-y-4">
      {parseDiff(text.data).map((f) => (
        <figure key={f.path} className="overflow-hidden rounded-2xl border border-line">
          <figcaption className="flex justify-between gap-4 border-b border-line bg-surface-2 px-4 py-2.5 font-mono text-[13px]"><span className="min-w-0 break-all">{f.path}</span><span className="shrink-0"><span className="text-ok">+{f.added}</span> <span className="text-err">-{f.removed}</span></span></figcaption>
          <div tabIndex={0} role="region" aria-label={`Changes to ${f.path}`} className="overflow-x-auto bg-bg py-2 font-mono text-[13px] leading-6">
            <div className="w-max min-w-full">{f.lines.map((l, i) => <div key={i} className={`flex px-4 ${LOOK[l.kind]}`}><span className="w-5 shrink-0 select-none">{SIGN[l.kind]}</span><span className="whitespace-pre">{l.text || " "}</span></div>)}</div>
          </div>
        </figure>
      ))}
    </div>
  );
}
