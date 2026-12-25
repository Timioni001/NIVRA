"use client";

import { useSyncExternalStore } from "react";
import { useInfiniteQuery as infinite, useQuery as query, type DefaultError, type InfiniteData, type QueryKey, type UseInfiniteQueryOptions, type UseInfiniteQueryResult, type UseQueryOptions, type UseQueryResult } from "@tanstack/react-query";

const never = () => () => {};
/** False on the server and while a part of the page hydrates, then true. */
export const useHydrated = (): boolean => useSyncExternalStore(never, () => true, () => false);

/**
 * TanStack Query, except that nothing is shown before hydration. The page hydrates in parts, and an answer that arrives
 * between two of them would make the later part differ from the HTML the server sent.
 */
export function useQuery<T, E = DefaultError, D = T, K extends QueryKey = QueryKey>(options: UseQueryOptions<T, E, D, K>): UseQueryResult<D, E> {
  const q = query(options);
  return useHydrated() ? q : ({ ...q, data: undefined, error: null } as UseQueryResult<D, E>);
}
export function useInfiniteQuery<T, K extends QueryKey, P>(options: UseInfiniteQueryOptions<T, DefaultError, InfiniteData<T, P>, K, P>): UseInfiniteQueryResult<InfiniteData<T, P>> {
  const q = infinite(options);
  return useHydrated() ? q : ({ ...q, data: undefined, error: null } as UseInfiniteQueryResult<InfiniteData<T, P>>);
}
