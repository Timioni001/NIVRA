import type { Metadata } from "next";
import { Checkpoints } from "@/components/screens/lists";

export const metadata: Metadata = { title: "Checkpoints" };
export default function Page() { return <Checkpoints />; }
