"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { ServiceWorkerRegister } from "@/components/service-worker-register";
import { ContextMenuProvider } from "@/components/ui/context-menu";
import { Toaster } from "sonner";

type Theme = "dark" | "light";

interface ThemeContextValue {
  theme: Theme;
  toggle: () => void;
  setTheme: (theme: Theme) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "dark",
  toggle: () => {},
  setTheme: () => {},
});

export function useTheme() {
  return useContext(ThemeContext);
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>("dark");

  useEffect(() => {
    const current = document.documentElement.dataset.theme;
    setThemeState(current === "light" ? "light" : "dark");
  }, []);

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next);
    document.documentElement.classList.toggle("dark", next === "dark");
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("anon-theme", next);
    } catch {
      // ignore
    }
  }, []);

  const toggle = useCallback(() => {
    setTheme(theme === "dark" ? "light" : "dark");
  }, [theme, setTheme]);

  return (
    <ThemeContext.Provider value={{ theme, toggle, setTheme }}>
      <ContextMenuProvider>{children}</ContextMenuProvider>
      <ServiceWorkerRegister />
      <Toaster
        theme={theme}
        position="bottom-right"
        toastOptions={{
          className:
            "!rounded-xl !border !border-[var(--line-strong)] !bg-[var(--surface)] !text-[var(--fg)] !text-sm",
        }}
      />
    </ThemeContext.Provider>
  );
}
