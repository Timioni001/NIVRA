"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useHydrated, useQuery } from "@/lib/query";
import { nivra } from "@/lib/api";
import { Field, Select } from "./ui/form";

const LAST = "nivra.project";
export const useProjects = () => useQuery({ queryKey: ["projects"], queryFn: async () => (await nivra.projects.list()).data, refetchInterval: 30_000 });
const useOpen = () => useProjects().data?.filter((p) => !p.archived_at);

/** The project a list is narrowed to. It lives in the address, so a link shows the same list. */
export const useProjectFilter = (): string | undefined => useSearchParams().get("project") ?? undefined;
export function ProjectFilter() {
  const router = useRouter();
  const path = usePathname();
  const value = useProjectFilter() ?? "";
  const { data } = useProjects();
  if (!data || data.length < 2) return null;
  return <Select aria-label="Project" value={value} onChange={(e) => router.replace(e.target.value ? `${path}?project=${e.target.value}` : path)} className="h-10 w-44 rounded-full"><option value="">All projects</option>{data.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>;
}

/** The project a new thing goes in: the one asked for, the last one used, or the first. */
export function useProjectChoice(): [string | undefined, (id: string) => void] {
  const asked = useProjectFilter();
  const open = useOpen();
  const [picked, setPicked] = useState<string>();
  const last = useHydrated() ? localStorage.getItem(LAST) : null;
  const wanted = picked ?? asked ?? last;
  const id = open?.some((p) => p.id === wanted) ? wanted! : open?.[0]?.id;
  return [id, (next) => { localStorage.setItem(LAST, next); setPicked(next); }];
}
export function ProjectField({ value, onChange }: { value: string | undefined; onChange: (id: string) => void }) {
  const open = useOpen();
  if (!open || open.length < 2) return null;
  return <Field label="Project"><Select value={value} onChange={(e) => onChange(e.target.value)}>{open.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>;
}
