"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type { List } from "@/lib/api";
import { Failure, RowsLoading } from "./basics";

export interface Column<T> {
  head: string;
  cell: (item: T) => ReactNode;
  /** On a phone: the first column is the title, `side` sits beside it, `hide` is left out, the rest go below. */
  phone?: "side" | "hide";
  className?: string;
}

/** Rows of a table on a wide screen, a list of cards on a narrow one. */
export function Table<T extends { id: string | number }>({ items, columns, href, label }: { items: T[]; columns: Column<T>[]; href?: (item: T) => string; label: string }) {
  const [first, ...rest] = columns as [Column<T>, ...Column<T>[]];
  const title = (item: T) => (href ? <Link href={href(item)} className="font-medium after:absolute after:inset-0 hover:underline">{first.cell(item)}</Link> : <span className="font-medium">{first.cell(item)}</span>);
  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">{label}</caption>
          <thead><tr className="border-b border-line">{columns.map((c) => <th key={c.head} scope="col" className={`whitespace-nowrap px-5 py-3 text-[13px] font-normal text-ink-3 ${c.className ?? ""}`}>{c.head}</th>)}</tr></thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id} className={`relative border-b border-line last:border-0 ${href ? "transition-colors hover:bg-surface-2" : ""}`}>
                <th scope="row" className="max-w-72 truncate px-5 py-3.5 font-normal">{title(item)}</th>
                {rest.map((c) => <td key={c.head} className={`px-5 py-3.5 text-ink-2 ${c.className ?? ""}`}>{c.cell(item)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="divide-y divide-line md:hidden" aria-label={label}>
        {items.map((item) => (
          <li key={item.id} className="relative px-4 py-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 break-words text-[15px]">{title(item)}</div>
              <div className="relative shrink-0">{rest.filter((c) => c.phone === "side").map((c) => <span key={c.head}>{c.cell(item)}</span>)}</div>
            </div>
            <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[13px]">
              {rest.filter((c) => !c.phone).map((c) => <div key={c.head} className="flex min-w-0 gap-1.5"><dt className="text-ink-3">{c.head}</dt><dd className="min-w-0 truncate text-ink-2">{c.cell(item)}</dd></div>)}
            </dl>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Every state a list can be in: loading, failed, empty, filled, and with more to load. */
export function ListView<T extends { id: string | number }>({ list, empty, ...table }: { list: List<T>; empty: ReactNode; columns: Column<T>[]; href?: (item: T) => string; label: string }) {
  if (list.error && !list.items) return <Failure error={list.error} retry={() => void list.refetch()} />;
  if (!list.items) return <RowsLoading />;
  if (!list.items.length) return empty;
  return (
    <>
      <div className="card overflow-hidden"><Table items={list.items} {...table} /></div>
      {list.hasNextPage && <div className="mt-4 flex justify-center"><button type="button" className="pill-line" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>{list.isFetchingNextPage ? "Loading" : "Show more"}</button></div>}
    </>
  );
}
