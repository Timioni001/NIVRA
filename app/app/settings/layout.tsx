import type { ReactNode } from "react";
import { SettingsFrame } from "@/components/screens/settings";

export default function Layout({ children }: { children: ReactNode }) { return <SettingsFrame>{children}</SettingsFrame>; }
