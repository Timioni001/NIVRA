import { Activity, Boxes, Camera, ChartNoAxesColumn, FileBox, FolderClosed, GitFork, LayoutGrid, Layers, Settings, BookOpen, type LucideIcon } from "lucide-react";

export interface NavItem { href: string; label: string; icon: LucideIcon; phone?: boolean }

/** Primary pages. On a phone the ones marked `phone` sit in the bottom bar. */
export const NAV: NavItem[] = [
  { href: "/app", label: "Overview", icon: LayoutGrid, phone: true },
  { href: "/app/projects", label: "Projects", icon: FolderClosed },
  { href: "/app/environments", label: "Environments", icon: Boxes, phone: true },
  { href: "/app/templates", label: "Templates", icon: Layers, phone: true },
  { href: "/app/executions", label: "Executions", icon: Activity, phone: true },
  { href: "/app/forks", label: "Forks", icon: GitFork },
  { href: "/app/checkpoints", label: "Checkpoints", icon: Camera },
];
export const MORE: NavItem[] = [
  { href: "/app/artifacts", label: "Artifacts", icon: FileBox },
  { href: "/app/usage", label: "Usage", icon: ChartNoAxesColumn },
  { href: "/app/settings", label: "Settings", icon: Settings },
  { href: "/docs", label: "Docs", icon: BookOpen },
];
export const isOn = (path: string, href: string): boolean => (href === "/app" ? path === "/app" : path === href || path.startsWith(`${href}/`));
