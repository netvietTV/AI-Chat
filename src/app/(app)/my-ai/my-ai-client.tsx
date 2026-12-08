"use client";

import { PageHeader } from "@/components/page-header";
import { ConnectionsSection } from "@/components/ai-settings/connections-section";
import { ModelsSection } from "@/components/ai-settings/models-section";
import type { ConnectionRow } from "@/components/ai-settings/shared";
import type { ModelConfig } from "@/models.config";

export function MyAiClient({
  connections,
  models,
  encryptionReady,
}: {
  connections: ConnectionRow[];
  models: ModelConfig[];
  encryptionReady: boolean;
}) {
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-5xl space-y-10 px-4 py-8 sm:px-6">
        <PageHeader
          title="AI của tôi"
          description="Thêm API key và model của riêng bạn. Chỉ bạn thấy và dùng được, chi phí tính vào key của bạn. Các model chung của team vẫn dùng bình thường."
        />
        <ConnectionsSection
          scope="personal"
          connections={connections}
          encryptionReady={encryptionReady}
          title="1. Nhà cung cấp & API key"
          description="Key hãng chính thức (Anthropic, OpenAI, Google) hoặc bên thứ 3 như Livecode."
        />
        <div className="space-y-4">
          <h2 className="font-heading text-lg font-semibold">2. Model của tôi</h2>
          <ModelsSection scope="personal" models={models} connections={connections} />
        </div>
      </div>
    </div>
  );
}
