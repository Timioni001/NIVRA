import type { Metadata } from "next";
import { ArtifactList } from "@/components/screens/lists";

export const metadata: Metadata = { title: "Artifacts" };
export default function Page() { return <ArtifactList />; }
