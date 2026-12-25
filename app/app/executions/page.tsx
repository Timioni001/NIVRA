import type { Metadata } from "next";
import { Executions } from "@/components/screens/lists";

export const metadata: Metadata = { title: "Executions" };
export default function Page() { return <Executions />; }
