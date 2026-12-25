"use client";

import type { ReactNode } from "react";
import { Moon, Sun } from "lucide-react";
import { ThemeProvider as NextThemes, useTheme } from "next-themes";

export const ThemeProvider = ({ children }: { children: ReactNode }) => <NextThemes attribute="class" defaultTheme="dark" enableSystem disableTransitionOnChange>{children}</NextThemes>;

/** Both icons render and CSS picks one, so nothing flashes on load. */
export function ThemeToggle({ className = "" }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <button type="button" onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")} aria-label="Switch between light and dark"
      className={`relative grid size-10 shrink-0 place-items-center rounded-full border border-line text-ink-2 transition-colors hover:border-line-2 hover:text-ink pointer-coarse:size-11 ${className}`}>
      <Sun className="size-4 scale-100 rotate-0 transition-transform duration-300 dark:scale-0 dark:-rotate-90" aria-hidden />
      <Moon className="absolute size-4 scale-0 rotate-90 transition-transform duration-300 dark:scale-100 dark:rotate-0" aria-hidden />
    </button>
  );
}
