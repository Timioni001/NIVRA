"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <main className="mx-auto max-w-lg px-4 py-24"><h1 className="font-display text-3xl font-semibold tracking-tight">This page stopped working</h1><p role="alert" className="mt-3 text-[15px] text-ink-2">Something went wrong while drawing it. Your machines and executions aren&apos;t affected.</p><button type="button" className="pill-ink mt-6" onClick={reset}>Load the page again</button></main>;
}
