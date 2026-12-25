import type { Metadata } from "next";
import { ExecutionScreen } from "@/components/screens/execution";

export const metadata: Metadata = { title: "Execution" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <ExecutionScreen id={(await params).id} />; }
