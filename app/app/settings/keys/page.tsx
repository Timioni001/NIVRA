import type { Metadata } from "next";
import { Keys } from "@/components/screens/settings";

export const metadata: Metadata = { title: "API keys" };
export default function Page() { return <Keys />; }
