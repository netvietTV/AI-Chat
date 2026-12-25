# NetViet AI Studio

## Mục tiêu
App nội bộ cho team marketing/sản xuất video, trải nghiệm như ChatGPT/Claude: chat với Claude, GPT, Gemini qua API trong một giao diện; có các trợ lý chuyên viết kịch bản video, livestream, prompt TVC/AI video, content marketing.

## Tech stack (phiên bản stable mới nhất)
Next.js App Router + TypeScript strict, Tailwind + shadcn/ui, Vercel AI SDK (@ai-sdk/anthropic, @ai-sdk/openai, @ai-sdk/google), Supabase (Postgres, Auth, Storage, RLS), deploy Vercel.

## Tính năng
1. Chat: sidebar lịch sử (tạo, đổi tên, xoá, ghim, tìm); chọn model, đổi model giữa hội thoại vẫn giữ lịch sử; streaming + nút Stop; render markdown, bảng, code highlight; copy, regenerate, tạo lại bằng model khác; sửa tin đã gửi; hiển thị token và chi phí mỗi tin.
2. Trợ lý: tên, mô tả, icon, system prompt, model mặc định, temperature, câu gợi ý. Seed 4 trợ lý: Kịch bản video ngắn (TikTok/Reels), Kịch bản livestream bán hàng, Prompt TVC/AI video (shot-by-shot), Content marketing. Admin chia sẻ cho team, member tạo trợ lý riêng.
3. Thư viện prompt có biến {{ten_bien}}; khi chèn thì hiện form điền biến.
4. File: ảnh gửi dạng vision; PDF/DOCX/TXT trích text phía server. Model không hỗ trợ thì báo rõ.
5. Xuất kết quả: copy markdown, tải .md và .docx.
6. Tài khoản: Supabase Auth (email + mật khẩu; có quên mật khẩu và đổi mật khẩu). Ai cũng tự đăng ký được (vai trò member = chỉ dùng). Vai trò admin = "Chủ" (thuannv06022001@gmail.com): quản lý API key, model, chia sẻ trợ lý/prompt, xem thành viên.

## Quy tắc kỹ thuật
- Chỉ gọi AI từ server. API key do Chủ nhập trong app (Quản trị → API key), lưu mã hoá AES-256-GCM bằng APP_ENCRYPTION_KEY (env server); env ANTHROPIC_API_KEY… là dự phòng. Key không lộ ra client, không ghi log.
- Model lưu trong bảng `ai_models`, Chủ quản lý trong Quản trị → Model (id, tên hiển thị, provider, context window, giá input/output per 1M token, vision, temperature, bật/tắt, mặc định). `models.config.ts` chỉ còn kiểu dữ liệu + calcCostUsd.
- Hội thoại vượt ~80% context window thì tóm tắt tin cũ, giữ tin gần nhất.
- Lỗi provider (sai key, hết quota, rate limit, sai model) hiển thị thông báo tiếng Việt dễ hiểu; retry 1 lần với lỗi 429/5xx.
- Validate input bằng zod; rate limit /api/chat theo user; RLS: user chỉ thấy dữ liệu của mình và tài nguyên được chia sẻ.

## Giao diện
Bố cục kiểu ChatGPT/Claude, tiếng Việt, responsive, dark/light mode. Màu: Primary #B91C1C, Secondary #F59E0B, Accent #1D4ED8, Dark #18181B, Light #F4F4F5. Font: Montserrat (heading), Be Vietnam Pro (body). Gọn, nhiều khoảng trắng.

## Cách làm việc (áp dụng cho mọi bước)
- Chỉ làm đúng bước tôi yêu cầu; không tự thêm tính năng, cần thì đề xuất trước.
- Xong mỗi bước: chạy typecheck + lint + build và sửa hết lỗi; hướng dẫn tôi test bằng ngôn ngữ dễ hiểu; git commit.
- Khi cần tôi thao tác (tạo tài khoản, lấy key, điền env), hướng dẫn từng bước cụ thể.
- Luôn cập nhật .env.example và README.

---

## Ghi chú kỹ thuật (dành cho AI khi mở phiên mới)

Trạng thái: Bước 1 → 7 xong. Đã thêm phân quyền 2 cấp (Chủ/Thành viên), đăng ký tự do, quản lý API key + model trong app (migration 0003). Thêm nhà cung cấp bên thứ 3 kiểu OpenAI (bảng `custom_providers`, migration 0004) — đang dùng Livecode (tên nhà cung cấp trong app; Base URL lưu trong DB, KHÔNG có streaming, KHÔNG có tool calling, ảnh phải gửi kiểu Anthropic → `custom_providers.image_format = 'anthropic'`, app đổi body bằng `transformRequestBody`; trả `charge_usd`). Bước tiếp: mỗi user tự thêm key + model riêng ở trang `/my-ai` (migration 0006: `owner_id` trên `custom_providers` và `ai_models`, `custom_providers.kind` = openai_compatible|anthropic|openai|google). Server actions kết nối/model ở `src/app/actions/ai-config.ts` (scope shared|personal); UI dùng chung ở `src/components/ai-settings/`. Supabase project đã chạy đủ 0001–0007.

- **Next.js 16**: `middleware` đổi tên thành `src/proxy.ts`. `params`/`searchParams` là Promise. Đã TẮT `cacheComponents` vì toàn bộ app phụ thuộc cookie đăng nhập. Đọc `node_modules/next/dist/docs/` trước khi dùng API lạ.
- **AI SDK v7**: dùng `instructions` (không phải `system`), đọc `result.stream` (không phải `fullStream`).
- **shadcn/ui style base-nova** dùng Base UI (`@base-ui/react`), không phải Radix: dùng prop `render={<Button/>}` thay cho `asChild`. Form dùng `<select>` native cho chắc.
- **Model**: bảng `ai_models`, đọc qua `getModelConfigs()` trong `src/lib/ai/providers.ts`. Claude 5.x KHÔNG nhận `temperature` (API trả lỗi 400) → `supports_temperature = false`. Key: `getProviderKeys()` (RPC `get_provider_keys` trả bản mã → `decryptSecret`, fallback env); `createLanguageModel(cfg, conns)` (provider 'custom' dùng `@ai-sdk/openai-compatible`). `ai_models.id` = id trong app (không đổi), `api_model_id` = tên gửi lên API. Nhà cung cấp không streaming → `/api/chat` dùng `generateText` rồi gửi 1 event `text`; chi phí ưu tiên `charge_usd` thật.
- **Menu chọn model** (`src/components/chat/model-picker.tsx`): Popover có ô tìm, nhóm theo hãng suy từ `apiModelId` (Claude/GPT/Gemini/Khác/Model của tôi), mức giá $–$$ ước tính theo tin ~2.000 token vào + 1.000 ra (`src/lib/model-groups.ts`). Model chat của Livecode có id `livecode:<api id>`; giá/model mới đồng bộ bằng nút **Đồng bộ giá & model** ở Quản trị → Model (`src/app/actions/model-sync.ts`: xem trước rồi áp dụng; đọc `GET /models` mode `text` qua `src/lib/ai/text-catalog.ts`, tên trường giá chưa được docs xác nhận nên đọc nhiều tên + có khung chẩn đoán khi không đọc được).
- **Luồng chat**: `/api/chat` trả NDJSON (`meta` → `text`… → `done` | `error`). Server tự ghi tin user/assistant vào DB, tính token + chi phí. Stop = client abort → server lưu phần đã sinh với `status = 'stopped'`.
- **Context dài**: `src/lib/ai/context.ts` ước lượng token; vượt 80% context window → tóm tắt tin cũ vào `conversations.summary`, mốc `summarized_until`.
- **Tốc độ**: Vercel chạy ở region `hnd1` (Tokyo, `vercel.json`) cho gần Supabase (ap-northeast-1). `getCurrentUser` dùng `getClaims()` (JWT ES256, xác thực tại server, không gọi Auth); `/api/chat` vẫn dùng `getUser()`. Mỗi trang trong `(app)` có `loading.tsx` (skeleton).
- **Bảo mật**: không dùng service-role key. Mọi truy vấn chạy bằng phiên của user → RLS quyết định. Vai trò: `current_user_role()` = 'admin' nếu email nằm trong `allowed_emails` với role admin, còn lại mọi user đăng nhập là 'member' (đã bỏ trigger whitelist ở 0003). Rate limit qua hàm SQL `check_rate_limit`.
- **Mật khẩu**: quên mật khẩu = server action `requestPasswordReset` gửi `resetPasswordForEmail(redirectTo /auth/confirm)` bằng client supabase-js `flowType: 'implicit'` (KHÔNG gửi từ trình duyệt: client SSR là PKCE → token_hash có tiền tố `pkce_` → verifyOtp trả 403 otp_expired) → email (mẫu `supabase/templates/recovery.html`, dán vào Supabase) chứa `/auth/confirm?token_hash=…&type=recovery` → người dùng bấm nút → server action `verifyOtp` (`src/app/actions/password-recovery.ts`, không PKCE nên khác trình duyệt vẫn được, máy quét link không làm hỏng token) → đặt cookie `nv_pw_recovery` 15 phút → `/reset-password` (không có cookie thì chuyển /account) → xong gọi `finishRecovery` (signOut others + xoá cookie). Link `?code=` kiểu cũ vẫn qua `/auth/callback?next=/reset-password`. Đổi mật khẩu ở `/account` (xác minh mật khẩu cũ bằng `signInWithPassword` rồi `updateUser`). Form dùng chung `src/components/auth/password-form.tsx`. Đã bỏ đăng nhập Google.
- **File**: trình duyệt upload thẳng lên Supabase Storage bucket `attachments` (thư mục `<user_id>/`), sau đó `/api/files/process` trích text (unpdf, mammoth) và lưu bảng `files`.
- **Studio media** (migration 0007): bảng `media_models` (Chủ chọn từ `GET /models` của nhà cung cấp, lưu `controls` + `rates`) và `media_generations` (RLS: của mình hoặc `shared`). `POST /api/media` kiểm tra tuỳ chọn theo `controls` (`src/lib/media/params.ts`), ảnh tham chiếu = link ký tạm 1h từ bucket `attachments/<uid>/media/`, gọi `POST /generations` với `Idempotency-Key` = id bản ghi. Client poll `GET /api/media/[id]` mỗi 4s, server hỏi nhà cung cấp rồi cập nhật. Code: `src/lib/media/*`, `src/app/actions/media.ts`, `src/app/(app)/studio`, `src/components/studio`, tab Media ở `src/components/ai-settings/media-section.tsx`.
- **DB**: migration trong `supabase/migrations/` — chạy theo thứ tự số.
