import type { Metadata } from "next";
import { NewFork } from "@/components/forms/machine";

export const metadata: Metadata = { title: "Fork machines" };
export default function Page() { return <NewFork />; }
