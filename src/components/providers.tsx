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

function readStoredTheme(): Theme {
  if (typeof window === "undefined") return "dark";
  try {
    const ls = localStorage.getItem("anon-theme");
    if (ls === "light" || ls === "dark") return ls;
  } catch {
    // ignore storage access issues
  }
  try {
    const m = document.cookie.match(/(?:^|;\s*)anon-theme=(light|dark)(?:;|$)/);
    if (m && (m[1] === "light" || m[1] === "dark")) return m[1];
  } catch {
    // ignore cookie errors
  }
  const attr = document.documentElement.dataset.theme;
  if (attr === "light" || attr === "dark") return attr;
  return window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

function applyThemeToDom(next: Theme) {
  const root = document.documentElement;
  root.classList.toggle("dark", next === "dark");
  root.dataset.theme = next;
  root.style.colorScheme = next;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>("dark");

  useEffect(() => {
    const sync = () => {
      const resolved = readStoredTheme();
      applyThemeToDom(resolved);
      setThemeState(resolved);
    };
    sync();

    const handleStorage = (e: StorageEvent) => {
      if (e.key === "anon-theme" && (e.newValue === "light" || e.newValue === "dark")) {
        applyThemeToDom(e.newValue);
        setThemeState(e.newValue);
      }
    };
    const handlePageShow = () => {
      sync();
    };
    window.addEventListener("storage", handleStorage);
    window.addEventListener("pageshow", handlePageShow);
    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("pageshow", handlePageShow);
    };
  }, []);

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next);
    applyThemeToDom(next);
    try {
      localStorage.setItem("anon-theme", next);
    } catch {
      // ignore
    }
    try {
      document.cookie = `anon-theme=${next}; path=/; max-age=31536000; SameSite=Lax`;
    } catch {
      // ignore
    }
  }, []);

  const toggle = useCallback(() => {
    setThemeState((prev) => {
      const next: Theme = prev === "dark" ? "light" : "dark";
      applyThemeToDom(next);
      try {
        localStorage.setItem("anon-theme", next);
      } catch {
        // ignore
      }
      try {
        document.cookie = `anon-theme=${next}; path=/; max-age=31536000; SameSite=Lax`;
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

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
