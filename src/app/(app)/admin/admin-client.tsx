"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/page-header";
import { addAllowedEmail, removeAllowedEmail, updateAllowedEmailRole } from "@/app/actions/admin";
import type { AllowedEmail, Profile } from "@/lib/types";

const selectClass = "h-8 rounded-lg border border-input bg-transparent px-2 text-sm dark:bg-input/30";

export function AdminClient({
  currentEmail,
  allowed,
  profiles,
}: {
  currentEmail: string;
  allowed: AllowedEmail[];
  profiles: Profile[];
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("member");
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  const profileByEmail = new Map(profiles.map((p) => [p.email.toLowerCase(), p]));

  function act(fn: () => Promise<{ ok: boolean; error?: string }>, success: string) {
    startTransition(async () => {
      const r = await fn();
      if (!r.ok) return void toast.error(r.error ?? "Có lỗi xảy ra.");
      toast.success(success);
      router.refresh();
    });
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-4xl space-y-8 px-4 py-8 sm:px-6">
        <PageHeader
          title="Quản trị"
          description="Chỉ email có trong danh sách dưới đây mới đăng nhập được. Xoá email khỏi danh sách = khoá quyền truy cập ngay lập tức."
        />

        <form
          className="grid gap-3 rounded-2xl border bg-card p-4 sm:grid-cols-[1fr_9rem_1fr_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            act(async () => {
              const r = await addAllowedEmail(email, role, note);
              if (r.ok) {
                setEmail("");
                setNote("");
              }
              return r;
            }, "Đã thêm email.");
          }}
        >
          <Input type="email" required placeholder="email@congty.vn" value={email} onChange={(e) => setEmail(e.target.value)} />
          <select value={role} onChange={(e) => setRole(e.target.value)} className={`${selectClass} h-9`}>
            <option value="member">Thành viên</option>
            <option value="admin">Admin</option>
          </select>
          <Input placeholder="Ghi chú (tuỳ chọn)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
          <Button type="submit" disabled={pending}>
            <UserPlus />
            Thêm
          </Button>
        </form>

        <div className="overflow-x-auto rounded-2xl border">
          <table className="w-full text-sm">
            <thead className="bg-muted/60 text-left text-xs text-muted-foreground uppercase">
              <tr>
                <th className="px-4 py-3 font-medium">Email</th>
                <th className="px-4 py-3 font-medium">Vai trò</th>
                <th className="px-4 py-3 font-medium">Trạng thái</th>
                <th className="px-4 py-3 font-medium">Ghi chú</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {allowed.map((a) => {
                const profile = profileByEmail.get(a.email);
                const isMe = a.email === currentEmail;
                return (
                  <tr key={a.email}>
                    <td className="px-4 py-3">
                      <p className="font-medium">{a.email}</p>
                      {profile?.full_name && <p className="text-xs text-muted-foreground">{profile.full_name}</p>}
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={a.role}
                        disabled={pending}
                        onChange={(e) =>
                          act(() => updateAllowedEmailRole(a.email, e.target.value), "Đã cập nhật vai trò.")
                        }
                        className={selectClass}
                      >
                        <option value="member">Thành viên</option>
                        <option value="admin">Admin</option>
                      </select>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {profile ? (
                        <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-emerald-700 dark:text-emerald-400">
                          Đã đăng ký
                        </span>
                      ) : (
                        <span className="rounded-full bg-muted px-2 py-0.5 text-muted-foreground">Chưa đăng nhập</span>
                      )}
                    </td>
                    <td className="max-w-48 truncate px-4 py-3 text-muted-foreground">{a.note}</td>
                    <td className="px-4 py-3 text-right">
                      {!isMe && (
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          disabled={pending}
                          aria-label={`Xoá ${a.email}`}
                          title="Xoá khỏi whitelist"
                          onClick={() => {
                            if (confirm(`Xoá ${a.email} khỏi whitelist? Người này sẽ không vào được app nữa.`)) {
                              act(() => removeAllowedEmail(a.email), "Đã xoá email.");
                            }
                          }}
                        >
                          <Trash2 />
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
