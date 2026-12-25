import type { Metadata } from "next";
import { ProjectScreen } from "@/components/screens/projects";

export const metadata: Metadata = { title: "Project" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <ProjectScreen id={(await params).id} />; }
