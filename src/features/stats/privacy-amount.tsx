"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";

const STORAGE_KEY = "anon-stats-hide-amounts";

interface StatsPrivacyContextValue {
  hideAmounts: boolean;
  toggleHideAmounts: () => void;
}

const StatsPrivacyContext = createContext<StatsPrivacyContextValue>({
  hideAmounts: false,
  toggleHideAmounts: () => {},
});

export function StatsPrivacyProvider({ children }: { children: React.ReactNode }) {
  const [hideAmounts, setHideAmounts] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem(STORAGE_KEY) === "1") {
        setHideAmounts(true);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  function toggleHideAmounts() {
    setHideAmounts((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }

  return (
    <StatsPrivacyContext.Provider value={{ hideAmounts, toggleHideAmounts }}>
      {children}
    </StatsPrivacyContext.Provider>
  );
}

export function useStatsPrivacy() {
  return useContext(StatsPrivacyContext);
}

export function formatYuan(cents: number, opts?: { signed?: boolean }): string {
  const abs = Math.abs(cents) / 100;
  const formatted = abs.toLocaleString("zh-CN", {
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  if (opts?.signed) {
    if (cents > 0) return `+¥${formatted}`;
    if (cents < 0) return `-¥${formatted}`;
  }
  return `¥${formatted}`;
}

export function PrivacyToggleButton() {
  const { hideAmounts, toggleHideAmounts } = useStatsPrivacy();
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className="no-print"
      onClick={toggleHideAmounts}
      aria-pressed={hideAmounts}
    >
      {hideAmounts ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
      {hideAmounts ? "已隐藏金额" : "隐藏金额"}
    </Button>
  );
}

export function MaskedAmount({
  cents,
  signed = false,
  className,
}: {
  cents: number;
  signed?: boolean;
  className?: string;
}) {
  const { hideAmounts } = useStatsPrivacy();
  if (hideAmounts) {
    return (
      <span className={className} aria-label="金额已隐藏">
        ¥••••
      </span>
    );
  }
  return <span className={className}>{formatYuan(cents, { signed })}</span>;
}
