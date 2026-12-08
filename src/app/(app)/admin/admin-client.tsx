"use client";

import { useState } from "react";
import { Crown, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/page-header";
import { deleteProviderKey, saveProviderKey } from "@/app/actions/admin";
import { PROVIDER_LABELS, type ModelConfig } from "@/models.config";
import { ConnectionsSection } from "@/components/ai-settings/connections-section";
import { ModelsSection } from "@/components/ai-settings/models-section";
import { MediaSection, type MediaProviderOption } from "@/components/ai-settings/media-section";
import type { MediaModel } from "@/lib/media/types";
import { dateFmt, useAction, type ConnectionRow, type KeyStatus } from "@/components/ai-settings/shared";

export type { ConnectionRow, KeyStatus };

export interface MemberRow {
  id: string;
  email: string;
  name: string | null;
  createdAt: string;
  isOwner: boolean;
}

export function AdminClient({
  keys,
  connections,
  models,
  members,
  mediaModels,
  mediaProviders,
  encryptionReady,
}: {
  keys: KeyStatus[];
  connections: ConnectionRow[];
  models: ModelConfig[];
  members: MemberRow[];
  mediaModels: (MediaModel & { customProviderId: string })[];
  mediaProviders: MediaProviderOption[];
  encryptionReady: boolean;
}) {
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        <PageHeader
          title="Quản trị"
          description="Chỉ tài khoản Chủ thấy trang này. Thành viên chỉ dùng các model bạn bật ở đây."
        />
        <Tabs defaultValue="keys">
          <TabsList>
            <TabsTrigger value="keys">API key</TabsTrigger>
            <TabsTrigger value="models">Model</TabsTrigger>
            <TabsTrigger value="media">Media</TabsTrigger>
            <TabsTrigger value="members">Thành viên ({members.length})</TabsTrigger>
          </TabsList>
          <TabsContent value="keys" className="pt-4">
            <KeysSection keys={keys} encryptionReady={encryptionReady} />
            <div className="mt-10">
              <ConnectionsSection
                scope="shared"
                connections={connections}
                encryptionReady={encryptionReady}
                title="Nhà cung cấp khác (dùng chung)"
                description="Bên thứ 3 như Livecode, hoặc thêm key hãng chính thức. Cả team dùng được model của các nhà cung cấp này."
              />
            </div>
          </TabsContent>
          <TabsContent value="models" className="pt-4">
            <ModelsSection scope="shared" models={models} keys={keys} connections={connections} />
          </TabsContent>
          <TabsContent value="media" className="pt-4">
            <MediaSection providers={mediaProviders} models={mediaModels} />
          </TabsContent>
          <TabsContent value="members" className="pt-4">
            <MembersSection members={members} />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

// ================================================================== API key

function KeysSection({ keys, encryptionReady }: { keys: KeyStatus[]; encryptionReady: boolean }) {
  return (
    <div className="space-y-4">
      {!encryptionReady && (
        <p className="rounded-xl border border-brand-secondary/40 bg-brand-secondary/10 p-4 text-sm">
          Server chưa có biến <code>APP_ENCRYPTION_KEY</code> nên chưa lưu key trong app được. Xem mục “API key” trong
          README.
        </p>
      )}
      <p className="text-sm text-muted-foreground">
        Key được mã hoá trước khi lưu và chỉ server giải mã khi gọi AI. Sau khi lưu, app chỉ hiện 4 ký tự cuối — không ai
        (kể cả bạn) xem lại được key đầy đủ.
      </p>
      <div className="grid gap-4 md:grid-cols-3">
        {keys.map((k) => (
          <KeyCard key={k.provider} status={k} disabled={!encryptionReady} />
        ))}
      </div>
    </div>
  );
}

function KeyCard({ status, disabled }: { status: KeyStatus; disabled: boolean }) {
  const { pending, act } = useAction();
  const [value, setValue] = useState("");

  let state: React.ReactNode;
  if (status.hint) {
    state = (
      <span className="text-emerald-700 dark:text-emerald-400">
        Đã lưu ••••{status.hint}
        {status.updatedAt && <> · {dateFmt.format(new Date(status.updatedAt))}</>}
      </span>
    );
  } else if (status.hasEnvKey) {
    state = <span className="text-muted-foreground">Đang dùng key trong biến môi trường</span>;
  } else {
    state = <span className="text-muted-foreground">Chưa có key</span>;
  }

  return (
    <form
      className="flex flex-col gap-3 rounded-2xl border bg-card p-4"
      onSubmit={(e) => {
        e.preventDefault();
        act(() => saveProviderKey(status.provider, value), "Đã lưu API key.", () => setValue(""));
      }}
    >
      <div className="flex items-center gap-2">
        <KeyRound className="size-4 text-muted-foreground" />
        <h3 className="font-semibold">{PROVIDER_LABELS[status.provider]}</h3>
      </div>
      <p className="text-xs">{state}</p>
      <Input
        type="password"
        autoComplete="off"
        placeholder={status.hint ? "Dán key mới để thay" : "Dán API key"}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        disabled={disabled}
      />
      <div className="flex gap-2">
        <Button type="submit" size="sm" className="flex-1" disabled={pending || disabled || !value.trim()}>
          Lưu key
        </Button>
        {status.hint && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => {
              if (confirm(`Xoá API key ${PROVIDER_LABELS[status.provider]}? Các model của hãng này sẽ ngừng hoạt động.`)) {
                act(() => deleteProviderKey(status.provider), "Đã xoá API key.");
              }
            }}
          >
            Xoá
          </Button>
        )}
      </div>
    </form>
  );
}

// ================================================================== Thành viên

function MembersSection({ members }: { members: MemberRow[] }) {
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Ai cũng tự đăng ký được và có quyền Thành viên: chat, dùng trợ lý, tạo trợ lý/prompt riêng. Chỉ Chủ quản lý API
        key, model và trợ lý/prompt chung của team.
      </p>
      <div className="overflow-x-auto rounded-2xl border">
        <table className="w-full text-sm">
          <thead className="bg-muted/60 text-left text-xs text-muted-foreground uppercase">
            <tr>
              <th className="px-4 py-3 font-medium">Email</th>
              <th className="px-4 py-3 font-medium">Vai trò</th>
              <th className="px-4 py-3 font-medium">Ngày đăng ký</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {members.map((m) => (
              <tr key={m.id}>
                <td className="px-4 py-3">
                  <p className="font-medium">{m.email}</p>
                  {m.name && <p className="text-xs text-muted-foreground">{m.name}</p>}
                </td>
                <td className="px-4 py-3">
                  {m.isOwner ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                      <Crown className="size-3" /> Chủ
                    </span>
                  ) : (
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">Thành viên</span>
                  )}
                </td>
                <td className="px-4 py-3 text-muted-foreground">{dateFmt.format(new Date(m.createdAt))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
