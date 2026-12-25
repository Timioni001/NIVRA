import type { Metadata } from "next";
import { Environments } from "@/components/screens/lists";

export const metadata: Metadata = { title: "Environments" };
export default function Page() { return <Environments />; }
