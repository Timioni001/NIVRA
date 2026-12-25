"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { ChevronDown, Ellipsis, LogOut, Search } from "lucide-react";
import { DropdownMenu as Menu } from "radix-ui";
import { NivraError } from "@nivra/sdk";
import { useQueryClient } from "@tanstack/react-query";
import { useQuery } from "@/lib/query";
import { nivra, useMe } from "@/lib/api";
import { Mark } from "./mark";
import { MORE, NAV, isOn, type NavItem } from "./nav";
import { ThemeToggle } from "./theme";

const loadPalette = () => import("./palette");
const Palette = dynamic(loadPalette, { ssr: false });

const PANEL = "z-50 min-w-56 rounded-2xl border border-line bg-surface p-1.5 shadow-[0_12px_40px_rgb(0_0_0/0.18)] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95";
const ITEM = "flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 text-sm text-ink-2 outline-none data-[highlighted]:bg-surface-3 data-[highlighted]:text-ink";

function MoreMenu({ path, phone = false }: { path: string; phone?: boolean }) {
  const items: NavItem[] = phone ? [...NAV.filter((n) => !n.phone), ...MORE] : MORE;
  const active = items.find((n) => isOn(path, n.href));
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger className={phone
        ? `flex min-h-14 flex-col items-center justify-center gap-1 text-[11px] ${active ? "font-medium text-ink" : "text-ink-3"}`
        : `inline-flex min-h-8 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-[13px] transition-colors data-[state=open]:bg-surface-3 data-[state=open]:text-ink ${active ? "bg-surface-3 font-medium text-ink" : "text-ink-2 hover:text-ink"}`}>
        {phone ? <><Ellipsis className="size-5" strokeWidth={1.8} aria-hidden />More</> : <>{active?.label ?? "More"}<ChevronDown className="size-3.5" aria-hidden /></>}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content side={phone ? "top" : "bottom"} align={phone ? "end" : "center"} sideOffset={8} collisionPadding={12} className={PANEL}>
          {items.map((n) => <Menu.Item key={n.href} asChild><Link href={n.href} aria-current={isOn(path, n.href) ? "page" : undefined} className={ITEM}><n.icon className="size-4" strokeWidth={1.8} aria-hidden />{n.label}</Link></Menu.Item>)}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

/** Whether machines can be made right now. It says so in words, and leads to where the connection is set. */
function Connection() {
  const { data } = useQuery({ queryKey: ["virtax"], queryFn: () => nivra.settings.virtax(), refetchInterval: 30_000 });
  if (!data) return null;
  const ok = data.status === "connected";
  return (
    <Link href="/app/settings" className={`hidden min-h-8 items-center gap-2 rounded-full border px-3 text-xs sm:inline-flex lg:hidden xl:inline-flex ${ok ? "border-line text-ink-2 hover:text-ink" : "border-err text-err"}`}>
      <span className={`size-1.5 rounded-full ${ok ? "bg-ok" : "bg-err"}`} aria-hidden />{ok ? "Virtax connected" : data.source === "none" ? "Connect Virtax" : "Virtax can't be reached"}
    </Link>
  );
}

function Account() {
  const router = useRouter();
  const client = useQueryClient();
  const { data: me } = useMe();
  if (!me) return <span className="size-10 rounded-full bg-surface-3" aria-hidden />;
  const leave = async () => { await nivra.auth.signOut(); client.clear(); router.push("/login"); };
  const go = async (id: string) => { await nivra.auth.switchOrganization(id); client.clear(); router.push("/app"); router.refresh(); };
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger aria-label={`Account: ${me.user.name}`} className="grid size-10 place-items-center rounded-full bg-ink font-display text-sm font-semibold text-bg pointer-coarse:size-11">{me.user.name.slice(0, 1).toUpperCase()}</Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="end" sideOffset={8} collisionPadding={12} className={PANEL}>
          <div className="px-3 pb-2 pt-1.5"><p className="text-sm font-medium">{me.user.name}</p><p className="text-xs text-ink-3">{me.user.email}</p></div>
          <Menu.Separator className="my-1 h-px bg-line" />
          <Menu.RadioGroup value={me.organization.id} onValueChange={(id) => void go(id)}>
            {me.organizations.map((o) => <Menu.RadioItem key={o.id} value={o.id} className={`${ITEM} justify-between`}><span className="truncate">{o.name}</span><span className="text-xs text-ink-3">{o.id === me.organization.id ? "Current" : "Switch"}</span></Menu.RadioItem>)}
          </Menu.RadioGroup>
          <Menu.Separator className="my-1 h-px bg-line" />
          <Menu.Item className={ITEM} onSelect={() => void leave()}><LogOut className="size-4" aria-hidden />Sign out</Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const { error } = useMe();
  const [palette, setPalette] = useState(false);
  const [wanted, setWanted] = useState(false);

  // Ready before it is first opened, so nothing typed right after Ctrl K is lost.
  useEffect(() => { const t = setTimeout(() => void loadPalette(), 1500); return () => clearTimeout(t); }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setWanted(true); setPalette((o) => !o); } };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);
  useEffect(() => { if (error instanceof NivraError && error.status === 401) router.replace(`/login?next=${encodeURIComponent(location.pathname + location.search)}`); }, [error, router]);

  return (
    <div className="min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-bg">Skip to content</a>
      <header className="sticky top-0 z-30 border-b border-line bg-bg/90 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1600px] items-center gap-4 px-4 md:px-6">
          <Link href="/app" className="flex min-h-11 shrink-0 items-center gap-2" aria-label="NIVRA overview"><Mark className="size-7" /><span className="font-display text-[17px] font-semibold tracking-tight lg:hidden xl:inline">NIVRA</span></Link>
          <nav className="mx-auto hidden items-center gap-0.5 lg:flex" aria-label="Main">
            {NAV.map((n) => <Link key={n.href} href={n.href} aria-current={isOn(path, n.href) ? "page" : undefined} className={`inline-flex min-h-8 items-center whitespace-nowrap rounded-full px-2.5 text-[13px] transition-colors ${isOn(path, n.href) ? "bg-surface-3 font-medium text-ink" : "text-ink-2 hover:text-ink"}`}>{n.label}</Link>)}
            <MoreMenu path={path} />
          </nav>
          <div className="ml-auto flex shrink-0 items-center gap-2 lg:ml-0">
            <Connection />
            <button type="button" onClick={() => { setWanted(true); setPalette(true); }} aria-label="Search and commands" className="grid size-10 place-items-center rounded-full border border-line text-ink-2 transition-colors hover:border-line-2 hover:text-ink pointer-coarse:size-11"><Search className="size-4" aria-hidden /></button>
            <ThemeToggle />
            <Account />
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto min-h-[calc(100svh-3.5rem)] max-w-[1600px] px-4 pb-32 pt-8 outline-none md:px-6 lg:pb-16">{children}</main>
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-bg/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden" aria-label="Main, bottom">
        {NAV.filter((n) => n.phone).map((n) => {
          const on = isOn(path, n.href);
          return <Link key={n.href} href={n.href} aria-current={on ? "page" : undefined} className={`flex min-h-14 flex-col items-center justify-center gap-1 text-[11px] ${on ? "font-medium text-ink" : "text-ink-3"}`}><n.icon className="size-5" strokeWidth={on ? 2.2 : 1.8} aria-hidden />{n.label}</Link>;
        })}
        <MoreMenu path={path} phone />
      </nav>
      {wanted && <Palette open={palette} onOpenChange={setPalette} />}
    </div>
  );
}
