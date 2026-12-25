import type { Metadata } from "next";
import { ForkScreen } from "@/components/screens/environment";

export const metadata: Metadata = { title: "Fork" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <ForkScreen id={(await params).id} />; }
