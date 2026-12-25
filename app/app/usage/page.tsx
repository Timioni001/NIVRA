import type { Metadata } from "next";
import { UsageScreen } from "@/components/screens/usage";

export const metadata: Metadata = { title: "Usage" };
export default function Page() { return <UsageScreen />; }
