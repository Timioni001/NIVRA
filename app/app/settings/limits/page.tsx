import type { Metadata } from "next";
import { Limits } from "@/components/screens/settings";

export const metadata: Metadata = { title: "Limits" };
export default function Page() { return <Limits />; }
