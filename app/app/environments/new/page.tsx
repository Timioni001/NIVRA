import type { Metadata } from "next";
import { NewEnvironment } from "@/components/forms/machine";

export const metadata: Metadata = { title: "Create an environment" };
export default function Page() { return <NewEnvironment />; }
