"use client";

import { useMutation, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { toast } from "sonner";
import { useInfiniteQuery, useQuery } from "./query";
import { Nivra, NivraError, type Page, type Role } from "@nivra/sdk";

/** The web app talks to NIVRA through the same client everyone else uses. */
export const nivra = new Nivra();

export const errorText = (error: unknown): string => (error instanceof Error ? error.message : "Something unexpected happened. Try again.");
export const isMissing = (error: unknown): boolean => error instanceof NivraError && error.status === 404;

/** The messages the server gave for single fields, by the field's path. */
export function fieldErrors(error: unknown): Record<string, string> {
  const issues = error instanceof NivraError ? (error.details as { issues?: { path: string; message: string }[] } | undefined)?.issues : undefined;
  return Object.fromEntries((issues ?? []).filter((i) => i.path).map((i) => [i.path, i.message]));
}

export const useMe = () => useQuery({ queryKey: ["me"], queryFn: () => nivra.me(), staleTime: 60_000 });

const RANK: Role[] = ["viewer", "developer", "admin", "owner"];
export function useCan(role: Role): boolean {
  const { data } = useMe();
  return data ? RANK.indexOf(data.role) >= RANK.indexOf(role) : false;
}

const FAST = 1500;
const SLOW = 15_000;

/** A list that grows page by page and refreshes quickly while something in it is moving. */
export function useList<T>(key: QueryKey, load: (cursor?: string) => Promise<Page<T>>, busy: (item: T) => boolean = () => false) {
  const q = useInfiniteQuery({
    queryKey: key, queryFn: ({ pageParam }) => load(pageParam), initialPageParam: undefined as string | undefined, getNextPageParam: (last: Page<T>) => last.next_cursor ?? undefined,
    refetchInterval: (query) => (query.state.data?.pages.some((p) => p.data.some(busy)) ? FAST * 2 : SLOW),
  });
  return { ...q, items: q.data?.pages.flatMap((p) => p.data) };
}
export type List<T> = ReturnType<typeof useList<T>>;

/** One thing, refreshed quickly while it is moving. */
export const useOne = <T,>(key: QueryKey, load: () => Promise<T>, busy: (item: T) => boolean = () => false) =>
  useQuery({ queryKey: key, queryFn: load, refetchInterval: (query) => (query.state.data && busy(query.state.data) ? FAST : SLOW), retry: (n, error) => !isMissing(error) && n < 1 });

/** A change. Everything on screen is read again afterwards, and a failure says what went wrong. */
export function useAct<A, R>(run: (input: A) => Promise<R>, options: { done?: string | ((r: R, input: A) => string); then?: (r: R, input: A) => void; quiet?: boolean } = {}) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: (r, input) => {
      void client.invalidateQueries();
      if (options.done) toast.success(typeof options.done === "string" ? options.done : options.done(r, input));
      options.then?.(r, input);
    },
    onError: (error) => { if (!options.quiet) toast.error(errorText(error)); },
  });
}
