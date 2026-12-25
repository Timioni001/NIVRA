import type { Metadata } from "next";
import { Docs } from "@/components/docs";

export const metadata: Metadata = { title: "Docs", description: "How to set NIVRA up, fork machines, run executions, and use the command line, the SDK and the API." };
export default function Page() { return <Docs />; }
