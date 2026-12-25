import Link from "next/link";
import { Art } from "@/components/art";

export default function NotFound() {
  return <main className="grid min-h-dvh place-items-center p-4"><div className="w-full max-w-lg"><Art kind="ascii" className="h-56 rounded-[28px]" /><h1 className="mt-8 font-display text-4xl font-semibold tracking-[-0.03em]">There is no page here</h1><p className="mt-3 text-[15px] text-ink-2">The address may be mistyped, or the page has moved.</p><div className="mt-6 flex gap-2"><Link href="/app" className="pill-ink">Open NIVRA</Link><Link href="/docs" className="pill-line">Read the docs</Link></div></div></main>;
}
