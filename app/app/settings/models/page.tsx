import type { Metadata } from "next";
import { Models } from "@/components/screens/settings";

export const metadata: Metadata = { title: "Models" };
export default function Page() { return <Models />; }
