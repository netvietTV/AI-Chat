"use client";

import { createContext, useContext } from "react";
import type { CurrentUser, PublicModel } from "@/lib/types";

interface AppContextValue {
  user: CurrentUser;
  models: PublicModel[];
  defaultModelId: string;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ value, children }: { value: AppContextValue; children: React.ReactNode }) {
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp phải nằm trong AppProvider");
  return ctx;
}
