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
6. Tài khoản: Supabase Auth (email + Google), chỉ email trong whitelist được vào; vai trò admin/member.

## Quy tắc kỹ thuật
- Chỉ gọi AI từ server. API key chỉ nằm trong env server, không lộ ra client, không ghi log.
- Mọi model khai báo trong 1 file models.config.ts (id, tên hiển thị, provider, context window, giá input/output per 1M token, hỗ trợ vision, bật/tắt). Model ID để placeholder, tôi tự điền.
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

Trạng thái: Bước 1 → 6 đã code xong, Bước 7 đã rà soát bảo mật + viết hướng dẫn deploy trong README.

- **Next.js 16**: `middleware` đổi tên thành `src/proxy.ts`. `params`/`searchParams` là Promise. Đã TẮT `cacheComponents` vì toàn bộ app phụ thuộc cookie đăng nhập. Đọc `node_modules/next/dist/docs/` trước khi dùng API lạ.
- **AI SDK v7**: dùng `instructions` (không phải `system`), đọc `result.stream` (không phải `fullStream`).
- **shadcn/ui style base-nova** dùng Base UI (`@base-ui/react`), không phải Radix: dùng prop `render={<Button/>}` thay cho `asChild`. Form dùng `<select>` native cho chắc.
- **Model**: khai báo trong `src/models.config.ts`. Claude 5.x KHÔNG nhận `temperature` (API trả lỗi 400) → cờ `supportsTemperature: false`. Model có `id` bắt đầu bằng `REPLACE_` coi như chưa cấu hình và bị ẩn khỏi danh sách chọn.
- **Luồng chat**: `/api/chat` trả NDJSON (`meta` → `text`… → `done` | `error`). Server tự ghi tin user/assistant vào DB, tính token + chi phí. Stop = client abort → server lưu phần đã sinh với `status = 'stopped'`.
- **Context dài**: `src/lib/ai/context.ts` ước lượng token; vượt 80% context window → tóm tắt tin cũ vào `conversations.summary`, mốc `summarized_until`.
- **Bảo mật**: không dùng service-role key. Mọi truy vấn chạy bằng phiên của user → RLS quyết định. Whitelist ở bảng `allowed_emails` (nguồn duy nhất cho vai trò), trigger `enforce_email_whitelist` chặn đăng ký email lạ. Rate limit qua hàm SQL `check_rate_limit`.
- **File**: trình duyệt upload thẳng lên Supabase Storage bucket `attachments` (thư mục `<user_id>/`), sau đó `/api/files/process` trích text (unpdf, mammoth) và lưu bảng `files`.
- **DB**: migration trong `supabase/migrations/` — chạy theo thứ tự số.
