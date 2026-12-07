# Bộ prompt build "NetViet AI Studio" bằng AI
 
App chat AI đa mô hình (Claude, GPT, Gemini qua API), có trợ lý chuyên viết kịch bản. Build từ đầu bằng AI coding tool.
 
Cách dùng: dán **Prompt 1** trước để AI nắm toàn bộ dự án, sau đó dán lần lượt **Bước 1 → 7**. Bước trước chạy ổn mới sang bước sau.
 
---
 
## 1. Chọn công cụ
 
| Công cụ | Ưu | Nhược |
|---|---|---|
| **Claude Code** (nên dùng) | Mạnh nhất với app full-stack, tự chạy lệnh/test/sửa lỗi, tự đọc CLAUDE.md nên nhớ dự án giữa các phiên | Cần cài Node.js + Git, làm quen terminal khoảng 1 buổi |
| Cursor | Giao diện editor dễ nhìn | Vẫn cần cài đặt, phải tự điều phối AI nhiều hơn |
| Lovable / Bolt.new | Chạy trên web, không cài gì | Ép stack riêng nên không dùng được prompt này; app phức tạp dễ rối, lỗi sâu khó sửa |
 
## 2. Chuẩn bị
 
- Tài khoản: GitHub, Supabase, Vercel.
- API key (nạp credit trước): Anthropic Console, OpenAI Platform, Google AI Studio.
  - Lưu ý: gói ChatGPT Plus / Claude Pro **không** bao gồm API, phải tạo key và trả theo token riêng.
- Cài: Node.js (bản LTS), Git, Claude Code.
 
---
 
## 3. Prompt 1 — Spec tổng (dán đầu tiên, trong thư mục trống)
 
```
Tôi không phải lập trình viên. Bạn là senior full-stack engineer, sẽ cùng tôi build từ đầu web app chat AI đa mô hình tên "NetViet AI Studio". Việc đầu tiên: lưu toàn bộ nội dung dưới đây thành file CLAUDE.md ở thư mục gốc, sau đó trả về kế hoạch ngắn (cấu trúc thư mục, schema DB, danh sách màn hình) và chỉ những câu hỏi thực sự cần. CHƯA viết code.
 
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
```
 
---
 
## 4. Prompt theo bước
 
### Bước 1 — Khung giao diện
```
Bước 1: Khởi tạo dự án theo CLAUDE.md. Dựng giao diện khung (sidebar, khung chat, ô nhập, chọn model, dark/light, màu và font brand) với dữ liệu giả. Chưa nối Supabase hay AI.
```
 
### Bước 2 — Database và đăng nhập
```
Bước 2: Nối Supabase: schema, migration SQL, RLS, đăng nhập email/Google, whitelist email, vai trò admin/member. Hướng dẫn tôi tạo project Supabase và điền env.
```
 
### Bước 3 — Chat với Claude
```
Bước 3: Chat thật với Claude: /api/chat, streaming, nút Stop, lưu hội thoại và tin nhắn vào DB, ghi token và chi phí mỗi tin.
```
 
### Bước 4 — Thêm GPT và Gemini
```
Bước 4: Thêm GPT và Gemini qua models.config.ts; chọn và đổi model giữa hội thoại; xử lý lỗi provider; quản lý context dài.
```
 
### Bước 5 — Trợ lý và thư viện prompt
```
Bước 5: Trợ lý và thư viện prompt; seed 4 trợ lý kịch bản kèm system prompt mẫu.
```
 
### Bước 6 — File và xuất kết quả
```
Bước 6: Upload ảnh/PDF/DOCX/TXT và xuất kết quả ra .md/.docx.
```
 
### Bước 7 — Bảo mật và deploy
```
Bước 7: Rà soát bảo mật (key không lộ ra client, RLS đúng, rate limit hoạt động), sau đó hướng dẫn tôi deploy lên Vercel từng bước.
```
 
### Tùy chọn — sau khi app chạy ổn
- So sánh 2–3 model song song với cùng một prompt.
- Canvas: sửa kịch bản dài trực tiếp, bôi đen đoạn bất kỳ để AI sửa riêng.
- Trang admin: hạn mức chi phí theo user, dashboard usage.
 
---
 
## 5. Nguyên tắc khi làm với AI
 
- **Gặp lỗi:** dán nguyên văn thông báo lỗi cho AI, không tự diễn đạt lại.
- **Sau mỗi bước:** kiểm tra AI đã git commit, để quay lại được bản trước nếu AI sửa hỏng.
- **Mở phiên mới:** gõ "Đọc CLAUDE.md và tiếp tục Bước X".
- **Model ID:** lấy từ trang docs chính thức của từng hãng rồi điền vào models.config.ts, vì tên model thay đổi liên tục.
 