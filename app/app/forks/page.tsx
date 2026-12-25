import type { Metadata } from "next";
import { Forks } from "@/components/screens/lists";

export const metadata: Metadata = { title: "Forks" };
export default function Page() { return <Forks />; }
