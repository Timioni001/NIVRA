import type { Metadata } from "next";
import { EnvironmentScreen } from "@/components/screens/environment";

export const metadata: Metadata = { title: "Environment" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <EnvironmentScreen id={(await params).id} />; }
