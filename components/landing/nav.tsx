import Link from "next/link";
import { Mark } from "../mark";
import { ThemeToggle } from "../theme";

const ANCHORS = [["How it works", "/#how"], ["Features", "/#features"], ["Developers", "/#developers"], ["Questions", "/#questions"], ["Docs", "/docs"]] as const;

export function LandingNav() {
  return (
    <header className="sticky top-3 z-30 px-3">
      <div className="mx-auto flex h-14 max-w-[1100px] items-center justify-between gap-3 rounded-full border border-line bg-bg/85 pl-4 pr-2 shadow-[0_8px_30px_rgb(0_0_0/0.06)] backdrop-blur-md">
        <Link href="/" className="flex min-h-11 items-center gap-2" aria-label="NIVRA home"><Mark className="size-7" /><span className="font-display text-[16px] font-semibold tracking-tight">NIVRA</span></Link>
        <nav className="hidden items-center gap-1 text-[13px] text-ink-2 lg:flex" aria-label="Sections">{ANCHORS.map(([label, href]) => <a key={href} href={href} className="rounded-full px-3 py-1.5 transition-colors hover:bg-surface-3 hover:text-ink">{label}</a>)}</nav>
        <div className="flex items-center gap-2"><ThemeToggle /><Link href="/app" className="pill-ink">Open NIVRA</Link></div>
      </div>
    </header>
  );
}
