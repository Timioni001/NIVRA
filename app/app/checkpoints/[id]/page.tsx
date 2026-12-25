import type { Metadata } from "next";
import { CheckpointScreen } from "@/components/screens/details";

export const metadata: Metadata = { title: "Checkpoint" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <CheckpointScreen id={(await params).id} />; }
