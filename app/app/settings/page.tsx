import type { Metadata } from "next";
import { Connection } from "@/components/screens/settings";

export const metadata: Metadata = { title: "Virtax connection" };
export default function Page() { return <Connection />; }
