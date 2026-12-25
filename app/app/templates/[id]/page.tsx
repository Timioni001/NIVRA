import type { Metadata } from "next";
import { TemplateScreen } from "@/components/screens/details";

export const metadata: Metadata = { title: "Template" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <TemplateScreen id={(await params).id} />; }
