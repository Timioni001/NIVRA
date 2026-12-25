import type { Metadata } from "next";
import { Members } from "@/components/screens/settings";

export const metadata: Metadata = { title: "Members" };
export default function Page() { return <Members />; }
