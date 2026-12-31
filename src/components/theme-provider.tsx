"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { GUEST_PREFERENCES_KEY } from "@/lib/guest-storage";

type Theme = "dark" | "light";
const ThemeContext = createContext<{ theme: Theme; setTheme: (theme: Theme) => void }>({ theme: "dark", setTheme: () => undefined });

export function ThemeProvider({ initialTheme, children }: { initialTheme: Theme; children: React.ReactNode }) {
  const [theme, setTheme] = useState<Theme>(initialTheme);
  useEffect(() => {
    let active = true;
    async function loadTheme() {
      try {
        const sessionResponse = await fetch("/api/account/session", { cache: "no-store" });
        if (!sessionResponse.ok) throw new Error("Account status could not be loaded.");
        const session = await sessionResponse.json() as { authenticated?: boolean };
        if (session.authenticated) {
          const settingsResponse = await fetch("/api/account/settings", { cache: "no-store" });
          if (!settingsResponse.ok) throw new Error("Account appearance settings could not be loaded.");
          const data = await settingsResponse.json() as { settings?: { theme?: unknown } };
          if (active && (data.settings?.theme === "dark" || data.settings?.theme === "light")) setTheme(data.settings.theme);
          return;
        }
        const saved = JSON.parse(localStorage.getItem(GUEST_PREFERENCES_KEY) ?? "null") as { theme?: unknown } | null;
        if (active && (saved?.theme === "dark" || saved?.theme === "light")) setTheme(saved.theme);
      } catch (reason) {
        console.warn("Appearance preference could not be loaded.", reason);
        if (active) setTheme(initialTheme);
      }
    }
    void loadTheme();
    return () => { active = false; };
  }, [initialTheme]);
  useEffect(() => { document.documentElement.dataset.theme = theme; document.documentElement.style.colorScheme = theme; }, [theme]);
  return <ThemeContext.Provider value={{ theme, setTheme }}>{children}</ThemeContext.Provider>;
}

export function useTheme() { return useContext(ThemeContext); }