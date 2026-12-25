"use client";

import { useRouter } from "next/navigation";
import { useQuery } from "@/lib/query";
import { Command } from "cmdk";
import { GitFork, Layers, Play, Plus, type LucideIcon } from "lucide-react";
import { nivra } from "@/lib/api";
import { MORE, NAV } from "./nav";

const DO: [string, string, LucideIcon][] = [
  ["Start an execution", "/app/executions/new", Play], ["Create an environment", "/app/environments/new", Plus], ["Build a template", "/app/templates/new", Layers],
  ["Fork machines", "/app/forks/new", GitFork], ["Create a project", "/app/projects?new=1", Plus],
];
const ITEM = "flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 text-sm text-ink-2 data-[selected=true]:bg-surface-3 data-[selected=true]:text-ink";
const GROUP = "[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-ink-3";

export default function Palette({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const things = useQuery({
    queryKey: ["palette"], enabled: open, staleTime: 5000,
    queryFn: async () => {
      const [x, e, t, c] = await Promise.all([nivra.executions.list({ limit: 50 }), nivra.environments.list({ limit: 50 }), nivra.templates.list({ limit: 50 }), nivra.checkpoints.list({ limit: 50 })]);
      return [...x.data.map((i) => ({ id: i.id, name: i.name, kind: "Execution", href: `/app/executions/${i.id}` })), ...e.data.map((i) => ({ id: i.id, name: i.name, kind: "Environment", href: `/app/environments/${i.id}` })),
        ...t.data.map((i) => ({ id: i.id, name: i.name, kind: "Template", href: `/app/templates/${i.id}` })), ...c.data.map((i) => ({ id: i.id, name: i.name, kind: "Checkpoint", href: `/app/checkpoints/${i.id}` }))];
    },
  });
  const go = (href: string) => { onOpenChange(false); router.push(href); };
  return (
    <Command.Dialog open={open} onOpenChange={onOpenChange} label="Search and commands" overlayClassName="fixed inset-0 z-50 bg-black/60"
      contentClassName="fixed inset-x-3 top-[12dvh] z-50 mx-auto max-w-xl overflow-hidden rounded-[22px] border border-line bg-surface shadow-[0_12px_40px_rgb(0_0_0/0.3)]">
      <Command.Input placeholder="Find an execution, an environment or a page" className="h-14 w-full border-b border-line bg-transparent px-5 text-base outline-none placeholder:text-ink-3" />
      <Command.List className="max-h-[60dvh] overflow-y-auto p-2">
        <Command.Empty className="px-3 py-10 text-center text-sm text-ink-3">Nothing matches. Try part of a name or an id.</Command.Empty>
        <Command.Group heading="Do" className={GROUP}>{DO.map(([label, href, Icon]) => <Command.Item key={href} value={label} onSelect={() => go(href)} className={ITEM}><Icon className="size-4" aria-hidden />{label}</Command.Item>)}</Command.Group>
        <Command.Group heading="Go to" className={GROUP}>{[...NAV, ...MORE].map((n) => <Command.Item key={n.href} value={n.label} onSelect={() => go(n.href)} className={ITEM}><n.icon className="size-4" aria-hidden />{n.label}</Command.Item>)}</Command.Group>
        {!!things.data?.length && <Command.Group heading="Open" className={GROUP}>{things.data.map((t) => <Command.Item key={t.id} value={`${t.name} ${t.id} ${t.kind}`} onSelect={() => go(t.href)} className={ITEM}><span className="min-w-0 flex-1 truncate">{t.name}</span><span className="text-xs text-ink-3">{t.kind}</span></Command.Item>)}</Command.Group>}
      </Command.List>
    </Command.Dialog>
  );
}
