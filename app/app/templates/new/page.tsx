import type { Metadata } from "next";
import { NewTemplate } from "@/components/forms/machine";

export const metadata: Metadata = { title: "Build a template" };
export default function Page() { return <NewTemplate />; }
