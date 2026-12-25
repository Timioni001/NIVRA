import { Suspense, type ReactNode } from "react";
import { Providers } from "@/components/providers";
import { Shell } from "@/components/shell";
import { PageLoading } from "@/components/ui/basics";

export const metadata = { robots: { index: false } };

export default function AppLayout({ children }: { children: ReactNode }) {
  return <Providers><Shell><Suspense fallback={<PageLoading />}>{children}</Suspense></Shell></Providers>;
}
