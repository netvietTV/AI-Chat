"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Bot,
  BookText,
  Cpu,
  KeyRound,
  LogOut,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Pin,
  PinOff,
  Search,
  ShieldCheck,
  Sparkles,
  SquarePen,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "./theme-toggle";
import { useApp } from "./app-context";
import {
  deleteConversation,
  renameConversation,
  searchConversations,
  setConversationPinned,
} from "@/app/actions/conversations";
import type { ConversationListItem } from "@/lib/types";
import { cn } from "@/lib/utils";

function useNavItems() {
  const { user } = useApp();
  return [
    { href: "/assistants", label: "Trợ lý", icon: Bot },
    { href: "/prompts", label: "Thư viện prompt", icon: BookText },
    { href: "/studio", label: "Studio", icon: Sparkles },
    { href: "/my-ai", label: "AI của tôi", icon: Cpu },
    ...(user.role === "admin" ? [{ href: "/admin", label: "Quản trị", icon: ShieldCheck }] : []),
  ];
}

export function Sidebar({
  conversations,
  onNavigate,
  onCollapse,
}: {
  conversations: ConversationListItem[];
  onNavigate?: () => void;
  /** Có thì hiện nút thu gọn (chỉ trên desktop) */
  onCollapse?: () => void;
}) {
  const { user } = useApp();
  const pathname = usePathname();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ConversationListItem[] | null>(null);
  const [renaming, setRenaming] = useState<ConversationListItem | null>(null);
  const [deleting, setDeleting] = useState<ConversationListItem | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [pending, startTransition] = useTransition();

  // Tìm kiếm (debounce 300ms) theo tiêu đề + nội dung
  useEffect(() => {
    const q = query.trim();
    if (!q) return;
    const t = setTimeout(async () => {
      setResults(await searchConversations(q));
    }, 300);
    return () => clearTimeout(t);
  }, [query]);

  const searching = query.trim().length > 0;
  const list = useMemo(() => (searching ? (results ?? []) : conversations), [searching, results, conversations]);
  const pinned = useMemo(() => list.filter((c) => c.pinned), [list]);
  const recent = useMemo(() => list.filter((c) => !c.pinned), [list]);

  const activeId = pathname.startsWith("/c/") ? pathname.split("/")[2] : null;

  function newChat() {
    onNavigate?.();
    router.push(`/?new=${Date.now()}`);
  }

  function togglePin(c: ConversationListItem) {
    startTransition(async () => {
      const r = await setConversationPinned(c.id, !c.pinned);
      if (!r.ok) toast.error(r.error);
      else if (query.trim()) setResults(await searchConversations(query));
    });
  }

  function submitRename() {
    if (!renaming) return;
    const target = renaming;
    startTransition(async () => {
      const r = await renameConversation(target.id, newTitle);
      if (!r.ok) return void toast.error(r.error);
      setRenaming(null);
      if (query.trim()) setResults(await searchConversations(query));
    });
  }

  function submitDelete() {
    if (!deleting) return;
    const target = deleting;
    startTransition(async () => {
      const r = await deleteConversation(target.id);
      if (!r.ok) return void toast.error(r.error);
      setDeleting(null);
      setResults((prev) => prev?.filter((c) => c.id !== target.id) ?? null);
      if (activeId === target.id) router.push("/");
    });
  }

  const navItems = useNavItems();

  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex items-center gap-2.5 px-4 pt-4 pb-3">
        <Logo />
        <span className="min-w-0 flex-1 truncate font-heading text-[15px] font-bold tracking-tight">NetViet AI Studio</span>
        {onCollapse && (
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onCollapse}
            aria-label="Thu gọn thanh bên"
            title="Thu gọn thanh bên"
            className="text-muted-foreground"
          >
            <PanelLeftClose />
          </Button>
        )}
      </div>

      <div className="space-y-1 px-3">
        <Button onClick={newChat} className="h-9 w-full justify-start gap-2">
          <SquarePen />
          Cuộc trò chuyện mới
        </Button>
        {navItems.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={cn(
              "flex h-9 items-center gap-2 rounded-lg px-3 text-sm transition-colors hover:bg-sidebar-accent",
              pathname.startsWith(item.href) && "bg-sidebar-accent font-medium",
            )}
          >
            <item.icon className="size-4 text-muted-foreground" />
            {item.label}
          </Link>
        ))}
      </div>

      <div className="relative px-3 pt-3 pb-2">
        <Search className="pointer-events-none absolute top-1/2 left-5.5 mt-0.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Tìm cuộc trò chuyện…"
          className="h-9 bg-background pr-8 pl-8"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            className="absolute top-1/2 right-5 mt-0.5 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            aria-label="Xoá tìm kiếm"
          >
            <X className="size-4" />
          </button>
        )}
      </div>

      <nav className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        {query.trim() && results === null && <p className="px-2 py-3 text-xs text-muted-foreground">Đang tìm…</p>}
        {list.length === 0 && (query.trim() ? results !== null : true) && (
          <p className="px-2 py-3 text-xs text-muted-foreground">
            {query.trim() ? "Không tìm thấy kết quả." : "Chưa có cuộc trò chuyện nào."}
          </p>
        )}
        {pinned.length > 0 && <SectionLabel>Đã ghim</SectionLabel>}
        {pinned.map((c) => (
          <ConversationRow
            key={c.id}
            c={c}
            active={c.id === activeId}
            onNavigate={onNavigate}
            onPin={() => togglePin(c)}
            onRename={() => {
              setNewTitle(c.title);
              setRenaming(c);
            }}
            onDelete={() => setDeleting(c)}
          />
        ))}
        {recent.length > 0 && <SectionLabel>{query.trim() ? "Kết quả" : "Gần đây"}</SectionLabel>}
        {recent.map((c) => (
          <ConversationRow
            key={c.id}
            c={c}
            active={c.id === activeId}
            onNavigate={onNavigate}
            onPin={() => togglePin(c)}
            onRename={() => {
              setNewTitle(c.title);
              setRenaming(c);
            }}
            onDelete={() => setDeleting(c)}
          />
        ))}
      </nav>

      <div className="flex items-center gap-2 border-t border-sidebar-border px-3 py-3">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-accent/15 text-xs font-semibold text-brand-accent uppercase">
          {user.name.slice(0, 1)}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{user.name}</p>
          <p className="truncate text-xs text-muted-foreground">
            {user.role === "admin" ? "Chủ" : "Thành viên"} · {user.email}
          </p>
        </div>
        <ThemeToggle />
        <Button
          variant="ghost"
          size="icon-sm"
          nativeButton={false}
          render={<Link href="/account" />}
          aria-label="Tài khoản / đổi mật khẩu"
          title="Tài khoản / đổi mật khẩu"
        >
          <KeyRound />
        </Button>
        <form action="/auth/signout" method="post">
          <Button type="submit" variant="ghost" size="icon-sm" aria-label="Đăng xuất" title="Đăng xuất">
            <LogOut />
          </Button>
        </form>
      </div>

      <Dialog open={renaming !== null} onOpenChange={(o) => !o && setRenaming(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Đổi tên cuộc trò chuyện</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitRename();
            }}
          >
            <Input value={newTitle} onChange={(e) => setNewTitle(e.target.value)} maxLength={200} autoFocus />
            <DialogFooter className="mt-4">
              <Button type="button" variant="outline" onClick={() => setRenaming(null)}>
                Huỷ
              </Button>
              <Button type="submit" disabled={pending || !newTitle.trim()}>
                Lưu
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={deleting !== null} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Xoá cuộc trò chuyện?</DialogTitle>
            <DialogDescription>
              “{deleting?.title}” và toàn bộ tin nhắn sẽ bị xoá vĩnh viễn.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)}>
              Huỷ
            </Button>
            <Button variant="destructive" onClick={submitDelete} disabled={pending}>
              Xoá
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Thanh bên thu gọn: chỉ còn icon, rê chuột xem tên */
export function SidebarRail({ onExpand }: { onExpand: () => void }) {
  const { user } = useApp();
  const pathname = usePathname();
  const router = useRouter();
  const navItems = useNavItems();
  const itemClass = "flex size-10 items-center justify-center rounded-lg transition-colors hover:bg-sidebar-accent";

  return (
    <div className="flex h-full flex-col items-center gap-1 bg-sidebar py-4 text-sidebar-foreground">
      <button
        type="button"
        onClick={onExpand}
        className="group relative mb-2 flex size-10 items-center justify-center rounded-lg hover:bg-sidebar-accent"
        aria-label="Mở rộng thanh bên"
        title="Mở rộng thanh bên"
      >
        <Logo className="size-8 transition-opacity group-hover:opacity-0" />
        <PanelLeftOpen className="absolute size-5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
      </button>
      <Button
        size="icon"
        onClick={() => router.push(`/?new=${Date.now()}`)}
        className="mb-1 size-10"
        aria-label="Cuộc trò chuyện mới"
        title="Cuộc trò chuyện mới"
      >
        <SquarePen />
      </Button>
      {navItems.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          title={item.label}
          aria-label={item.label}
          className={cn(itemClass, pathname.startsWith(item.href) && "bg-sidebar-accent")}
        >
          <item.icon className="size-[18px] text-muted-foreground" />
        </Link>
      ))}

      <div className="mt-auto flex flex-col items-center gap-1">
        <ThemeToggle />
        <Link
          href="/account"
          title={`${user.name} — Tài khoản`}
          aria-label="Tài khoản"
          className="mt-1 flex size-8 items-center justify-center rounded-full bg-brand-accent/15 text-xs font-semibold text-brand-accent uppercase"
        >
          {user.name.slice(0, 1)}
        </Link>
      </div>
    </div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <p className="px-2 pt-4 pb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{children}</p>;
}

function ConversationRow({
  c,
  active,
  onNavigate,
  onPin,
  onRename,
  onDelete,
}: {
  c: ConversationListItem;
  active: boolean;
  onNavigate?: () => void;
  onPin: () => void;
  onRename: () => void;
  onDelete: () => void;
}) {
  return (
    <div
      className={cn(
        "group relative flex items-center rounded-lg text-sm transition-colors hover:bg-sidebar-accent",
        active && "bg-sidebar-accent font-medium",
      )}
    >
      <Link href={`/c/${c.id}`} onClick={onNavigate} className="min-w-0 flex-1 truncate py-2 pr-8 pl-3" title={c.title}>
        {c.pinned && <Pin className="mr-1.5 inline size-3 -translate-y-px text-brand-secondary" />}
        {c.title}
      </Link>
      <DropdownMenu>
        <DropdownMenuTrigger
          className="absolute right-1 flex size-7 items-center justify-center rounded-md text-muted-foreground opacity-100 hover:bg-background hover:text-foreground data-popup-open:opacity-100 md:opacity-0 md:group-hover:opacity-100"
          aria-label="Tuỳ chọn"
        >
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuItem onClick={onPin}>
            {c.pinned ? <PinOff /> : <Pin />}
            {c.pinned ? "Bỏ ghim" : "Ghim"}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onRename}>
            <Pencil />
            Đổi tên
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={onDelete}>
            <Trash2 />
            Xoá
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
