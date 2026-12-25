import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Art } from "@/components/art";
import { Mark } from "@/components/mark";
import { Providers } from "@/components/providers";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <Providers>
      <main className="grid min-h-dvh p-3 lg:grid-cols-[1fr_1.1fr]">
        <div className="flex flex-col px-4 py-6 sm:px-10">
          <Link href="/" className="inline-flex min-h-11 items-center gap-2 self-start" aria-label="NIVRA home"><Mark className="size-7" /><span className="font-display text-[17px] font-semibold tracking-tight">NIVRA</span></Link>
          <div className="mx-auto my-auto w-full max-w-sm py-12"><Suspense>{children}</Suspense></div>
        </div>
        <Art kind="dawn" className="hidden rounded-[34px] lg:block"><p className="absolute inset-x-10 bottom-10 font-display text-5xl font-semibold leading-[1.05] tracking-[-0.035em] text-black">Prepare once.<br />Fork instantly.</p></Art>
      </main>
    </Providers>
  );
}
