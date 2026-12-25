import type { Metadata } from "next";
import { NewExecution } from "@/components/forms/execution";

export const metadata: Metadata = { title: "Start an execution" };
export default function Page() { return <NewExecution />; }
