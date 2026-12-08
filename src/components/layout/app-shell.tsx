"use client";

import { useState, useSyncExternalStore } from "react";
import { Menu } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/logo";
import { Sidebar, SidebarRail } from "./sidebar";
import type { ConversationListItem } from "@/lib/types";
import { cn } from "@/lib/utils";

// Nhớ trạng thái thu gọn thanh bên trên máy (localStorage)
const COLLAPSED_KEY = "sidebar-collapsed";
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const readCollapsed = () => localStorage.getItem(COLLAPSED_KEY) === "1";
function writeCollapsed(v: boolean) {
  localStorage.setItem(COLLAPSED_KEY, v ? "1" : "0");
  listeners.forEach((l) => l());
}

export function AppShell({
  conversations,
  children,
}: {
  conversations: ConversationListItem[];
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const collapsed = useSyncExternalStore(subscribe, readCollapsed, () => false);

  return (
    <div className="flex h-dvh overflow-hidden">
      {/* Sidebar desktop */}
      <aside
        className={cn(
          "hidden shrink-0 border-r border-sidebar-border transition-[width] duration-200 md:block",
          collapsed ? "w-16" : "w-72",
        )}
      >
        {collapsed ? (
          <SidebarRail onExpand={() => writeCollapsed(false)} />
        ) : (
          <Sidebar conversations={conversations} onCollapse={() => writeCollapsed(true)} />
        )}
      </aside>

      {/* Sidebar mobile */}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="w-80 p-0" showCloseButton={false}>
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <Sidebar conversations={conversations} onNavigate={() => setOpen(false)} />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center gap-2 border-b px-3 md:hidden">
          <Button variant="ghost" size="icon-sm" onClick={() => setOpen(true)} aria-label="Mở menu">
            <Menu />
          </Button>
          <Logo className="size-7" />
          <span className="font-heading text-sm font-bold">NetViet AI Studio</span>
        </header>
        <main className="min-h-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
