# NetViet AI Studio

App chat AI nội bộ cho team marketing & sản xuất video: chat với **Claude, GPT, Gemini** trong một giao diện, có **trợ lý viết kịch bản**, **thư viện prompt**, đính kèm **ảnh/PDF/DOCX/TXT**, xuất kết quả **.md/.docx**.

Công nghệ: Next.js 16 · TypeScript · Tailwind + shadcn/ui · Vercel AI SDK · Supabase (Postgres, Auth, Storage, RLS) · deploy Vercel.

---

## Mục lục

1. [Cài đặt trên máy](#1-cài-đặt-trên-máy)
2. [Tạo Supabase (database + đăng nhập)](#2-tạo-supabase-database--đăng-nhập)
3. [Điền biến môi trường](#3-điền-biến-môi-trường)
4. [Chạy thử](#4-chạy-thử)
5. [Thêm API key AI và model](#5-thêm-api-key-ai-và-model)
6. [Kiểm tra từng tính năng](#6-kiểm-tra-từng-tính-năng)
7. [Deploy lên Vercel](#7-deploy-lên-vercel)
8. [Bảo mật — đã rà soát những gì](#8-bảo-mật--đã-rà-soát-những-gì)
9. [Gặp lỗi thường gặp](#9-gặp-lỗi-thường-gặp)
10. [Cấu trúc thư mục](#10-cấu-trúc-thư-mục)

---

## 1. Cài đặt trên máy

Cần có: **Node.js bản LTS** (≥ 20) và **Git**.

```bash
npm install
```

## 2. Tạo Supabase (database + đăng nhập)

### 2.1 Tạo project
1. Vào <https://supabase.com> → **New project**.
2. Đặt tên (vd. `netviet-ai-studio`), đặt **Database password** (lưu lại), Region chọn **Southeast Asia (Singapore)**.
3. Đợi ~2 phút cho project khởi tạo xong.

### 2.2 Tạo bảng + phân quyền (chạy SQL)
1. Menu trái → **SQL Editor** → **New query**.
2. Mở file [supabase/migrations/0001_init.sql](supabase/migrations/0001_init.sql), copy **toàn bộ**, dán vào, bấm **Run**. Thấy `Success` là được.
3. Tạo query mới, làm tương tự với [supabase/migrations/0002_seed.sql](supabase/migrations/0002_seed.sql) (4 trợ lý kịch bản + 3 prompt mẫu).

### 2.3 Thêm chính bạn làm admin (BẮT BUỘC)
App chỉ cho email trong danh sách trắng (whitelist) đăng nhập. Chạy trong SQL Editor (đổi email thành email của bạn, **viết thường**):

```sql
insert into public.allowed_emails (email, role) values ('ban@congty.vn', 'admin');
```

Sau này thêm/bớt thành viên ngay trong app ở mục **Quản trị**.

### 2.4 Cấu hình đăng nhập
1. **Authentication → URL Configuration**:
   - **Site URL**: `http://localhost:3000` (khi deploy thì đổi thành domain Vercel).
   - **Redirect URLs** → Add: `http://localhost:3000/auth/callback` (sau này thêm `https://<domain>/auth/callback`).
2. **Đăng nhập bằng email**: mặc định đã bật. Supabase sẽ gửi email xác nhận khi đăng ký. Nếu muốn bỏ bước xác nhận (team nội bộ): **Authentication → Sign In / Providers → Email** → tắt **Confirm email**.
3. **Đăng nhập Google** (tuỳ chọn):
   1. Vào <https://console.cloud.google.com> → tạo project → **APIs & Services → OAuth consent screen** → chọn *External*, điền tên app + email → lưu.
   2. **Credentials → Create credentials → OAuth client ID** → loại *Web application*.
   3. Ở **Authorized redirect URIs** dán URL callback mà Supabase hiển thị trong **Authentication → Sign In / Providers → Google** (dạng `https://xxxx.supabase.co/auth/v1/callback`).
   4. Copy **Client ID** và **Client secret** dán vào trang Google provider của Supabase → bật **Enable** → Save.

## 3. Điền biến môi trường

1. Copy file `.env.example` thành `.env.local` (cùng thư mục).
2. Supabase → **Project Settings → API Keys**:
   - `NEXT_PUBLIC_SUPABASE_URL` = Project URL (dạng `https://xxxx.supabase.co`, xem ở **Project Settings → Data API**).
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` = **Publishable key** (`sb_publishable_...`). Project cũ chỉ có *anon public key* thì dán key đó vào cũng được.
3. API key AI: xem [mục 5](#5-thêm-api-key-ai-và-model). Chưa có key vẫn chạy được app, chỉ là chưa chat được.

> ⚠️ Tuyệt đối **không** dán `service_role` / `secret key` của Supabase vào app — app không cần đến nó.

## 4. Chạy thử

```bash
npm run dev
```

Mở <http://localhost:3000> → trang đăng nhập → tab **Đăng ký** bằng đúng email đã thêm ở bước 2.3 → (xác nhận email nếu có) → vào app.

Lệnh kiểm tra chất lượng (chạy trước mỗi lần commit):

```bash
npm run typecheck   # kiểm tra kiểu TypeScript
npm run lint        # kiểm tra code
npm run build       # build bản production
```

## 5. Thêm API key AI và model

> Gói ChatGPT Plus / Claude Pro **không** bao gồm API. Phải tạo API key riêng và nạp credit (trả theo token).

| Hãng | Lấy key ở đâu | Biến môi trường |
|---|---|---|
| Anthropic (Claude) | <https://console.anthropic.com> → API Keys | `ANTHROPIC_API_KEY` |
| OpenAI (GPT) | <https://platform.openai.com/api-keys> | `OPENAI_API_KEY` |
| Google (Gemini) | <https://aistudio.google.com/apikey> | `GOOGLE_GENERATIVE_AI_API_KEY` |

Điền vào `.env.local`, rồi **tắt server (Ctrl+C) và chạy lại `npm run dev`**.

### Khai báo model — file [src/models.config.ts](src/models.config.ts)
Mọi model nằm trong **một file duy nhất**. Mỗi model có: `id`, tên hiển thị, hãng, context window, giá input/output (USD / 1 triệu token), hỗ trợ ảnh, bật/tắt.

- **Claude** đã điền sẵn: Opus 5.5, Sonnet 5.5, Haiku 5.5 (kèm giá).
- **GPT và Gemini** đang để `REPLACE_WITH_...` → app tự ẩn. Lấy model ID chính xác từ trang docs chính thức ([OpenAI models](https://platform.openai.com/docs/models), [Gemini models](https://ai.google.dev/gemini-api/docs/models)), điền vào `id`, sửa `label` và giá. Muốn thêm nhiều model thì copy nguyên một khối `{ ... }`.
- `supportsTemperature`: Claude 5.x **không** nhận tham số temperature (gửi sẽ lỗi) nên để `false`. GPT/Gemini thường là `true` — nếu hãng báo lỗi temperature thì đổi thành `false`.
- `DEFAULT_MODEL_ID`: model mặc định khi mở cuộc trò chuyện mới.

Trong menu chọn model: model thiếu API key hiện chữ đỏ “Chưa cấu hình …” và không chọn được.

## 6. Kiểm tra từng tính năng

Làm lần lượt — mục nào không đúng như mô tả thì chụp màn hình/copy nguyên văn thông báo lỗi gửi lại.

**Đăng nhập & phân quyền**
- [ ] Đăng ký bằng email **không** có trong whitelist → báo “Email chưa được cấp quyền”.
- [ ] Email admin đăng nhập được, sidebar có mục **Quản trị**.
- [ ] Quản trị → thêm email đồng nghiệp với vai trò *Thành viên* → người đó đăng nhập được, **không** thấy mục Quản trị.
- [ ] Xoá email khỏi whitelist → người đó bị đẩy ra trang đăng nhập ở lần tải trang kế tiếp.

**Chat** (cần `ANTHROPIC_API_KEY`)
- [ ] Gõ câu hỏi → chữ chạy ra dần (streaming). Bấm nút ■ giữa chừng → dừng, hiện “Đã dừng theo yêu cầu”.
- [ ] Dưới câu trả lời có: tên model · token vào/ra · chi phí USD.
- [ ] Câu trả lời có bảng, danh sách, code → hiển thị đẹp, code có nút Copy.
- [ ] Nút 🔄 → “Tạo lại” hoặc chọn model khác để tạo lại.
- [ ] Rê chuột vào tin của bạn → ✏️ sửa → “Gửi lại” → AI trả lời lại từ tin đã sửa.
- [ ] Đổi model ở ô nhập giữa cuộc trò chuyện → model mới vẫn nhớ nội dung trước đó.
- [ ] Sidebar: cuộc trò chuyện mới hiện lên; menu ⋯ → Ghim / Đổi tên / Xoá; ô tìm kiếm tìm được theo tiêu đề và nội dung.
- [ ] Gửi liên tục > 20 tin trong 1 phút → báo “Bạn gửi quá nhanh”.

**Trợ lý & prompt**
- [ ] Mục **Trợ lý** có 4 trợ lý của team → “Bắt đầu chat” → thấy câu gợi ý → trả lời đúng vai trò.
- [ ] Thành viên tạo trợ lý riêng được, không có công tắc “Chia sẻ cho cả team”. Admin thì có.
- [ ] **Thư viện prompt** → thêm prompt có `{{san_pham}}` → trong khung chat bấm biểu tượng 📖 → chọn prompt → hiện form điền biến → chèn vào ô nhập.

**File & xuất kết quả**
- [ ] Bấm 📎 đính kèm ảnh → hỏi “ảnh này có gì?” → AI mô tả được.
- [ ] Đính kèm PDF/DOCX/TXT → hỏi “tóm tắt tài liệu” → AI đọc được nội dung.
- [ ] Nút ⬇ dưới câu trả lời → tải **.md** và **.docx** → mở bằng Word thấy đúng tiêu đề, bảng, danh sách.
- [ ] Nút copy → dán ra Notion/Docs được markdown.

**Giao diện**: nút 🌙/☀️ ở góc dưới sidebar đổi giao diện tối/sáng; thu nhỏ cửa sổ (hoặc mở trên điện thoại) → sidebar thành menu ☰.

## 7. Deploy lên Vercel

1. **Đưa code lên GitHub**
   - Vào <https://github.com/new> → tạo repository **Private** (vd. `netviet-ai-studio`), không tick thêm README.
   - Trong thư mục dự án chạy (đổi `<tên-github>`):
     ```bash
     git remote add origin https://github.com/<tên-github>/netviet-ai-studio.git
     git push -u origin main
     ```
2. **Import vào Vercel**
   - <https://vercel.com/new> → đăng nhập bằng GitHub → chọn repo → **Import**.
   - Framework tự nhận **Next.js**, giữ nguyên các mục Build.
   - Mở **Environment Variables**, thêm đủ các biến như trong `.env.local` (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`, `CHAT_RATE_LIMIT_PER_MINUTE`).
   - Bấm **Deploy**, đợi 1–3 phút → nhận domain dạng `https://netviet-ai-studio.vercel.app`.
3. **Báo domain mới cho Supabase**: **Authentication → URL Configuration**
   - **Site URL** = domain Vercel.
   - **Redirect URLs** thêm `https://<domain>/auth/callback`.
4. **Thử lại** đăng nhập + chat trên domain thật.
5. Về sau: mỗi lần `git push` lên nhánh `main`, Vercel tự deploy lại. Đổi biến môi trường trên Vercel thì phải **Redeploy** (Deployments → ⋯ → Redeploy) mới có hiệu lực.

> Gói Vercel Hobby giới hạn thời gian chạy mỗi request. Câu trả lời rất dài có thể bị cắt — khi đó cần gói Pro (route `/api/chat` đã đặt `maxDuration = 300` giây).

## 8. Bảo mật — đã rà soát những gì

- **API key AI chỉ nằm ở server**: chỉ đọc trong `src/lib/ai/providers.ts` (có `import "server-only"` — nếu lỡ import vào code trình duyệt, build sẽ báo lỗi). Danh sách model gửi xuống trình duyệt không chứa key. Log lỗi chỉ ghi tên hãng/model + thông báo đã dịch, không ghi key hay nội dung request.
- **Không dùng `service_role` key**: mọi truy vấn chạy bằng phiên đăng nhập của chính user → **RLS** của Postgres quyết định ai thấy gì:
  - Hội thoại, tin nhắn, file: chỉ chủ sở hữu.
  - Trợ lý, prompt: thấy cái của mình + cái được chia sẻ; chỉ **admin** được chia sẻ/sửa đồ chia sẻ.
  - Whitelist: chỉ admin đọc/sửa. Mọi policy còn kiểm tra email vẫn trong whitelist → xoá khỏi whitelist là mất quyền ngay.
  - File đính kèm: bucket Storage riêng tư, mỗi user chỉ đọc/ghi thư mục `<user_id>/` của mình; xem file qua link ký tạm 10 phút.
- **Chặn đăng ký email lạ ngay trong database** (trigger `enforce_email_whitelist`) — kể cả đăng nhập Google.
- **Rate limit** `/api/chat` theo từng user (mặc định 20 tin/phút) bằng hàm SQL `check_rate_limit`, không vượt được bằng cách mở nhiều tab.
- **Validate input bằng zod** ở mọi API route và server action; giới hạn độ dài tin nhắn, số file, dung lượng file (20MB), loại file.
- Trang được đánh dấu `noindex` để không lên Google.

Cách tự kiểm tra key không lộ: sau `npm run build`, chạy lệnh dưới — không được ra kết quả nào:
```bash
grep -rl "sk-ant-\|ANTHROPIC_API_KEY" .next/static
```

## 9. Gặp lỗi thường gặp

| Hiện tượng | Cách xử lý |
|---|---|
| Mở app bị chuyển tới trang “Chưa cấu hình xong” | Chưa có `.env.local` hoặc thiếu biến Supabase. Điền xong phải tắt và chạy lại `npm run dev`. |
| “Email chưa được cấp quyền” dù đã thêm | Email trong bảng `allowed_emails` phải **viết thường** và trùng khớp tuyệt đối. |
| Đăng nhập Google xong quay về lỗi | Kiểm tra Redirect URLs trong Supabase có `…/auth/callback` của đúng domain. |
| Model hiện “Chưa cấu hình …” | Thiếu API key của hãng đó, hoặc chưa restart server sau khi điền key. |
| “API key … không hợp lệ” / “hết credit” | Kiểm tra key trên trang của hãng, nạp thêm credit. |
| “Model … không tồn tại” | Model ID trong `models.config.ts` gõ sai hoặc tài khoản chưa có quyền dùng model đó. |
| Không trích được chữ từ PDF | PDF dạng ảnh scan — gửi dưới dạng ảnh (chụp màn hình trang) thay vì PDF. |

Khi nhờ AI sửa lỗi: **dán nguyên văn** thông báo lỗi (trong terminal hoặc F12 → Console).

## 10. Cấu trúc thư mục

```
src/
  models.config.ts          ← khai báo model AI (sửa ở đây)
  proxy.ts                  ← làm mới phiên đăng nhập, chặn người chưa đăng nhập
  app/
    (app)/                  ← các trang sau khi đăng nhập
      page.tsx              ← chat mới
      c/[id]/page.tsx       ← 1 cuộc trò chuyện
      assistants/ prompts/ admin/
    api/chat/route.ts       ← gọi AI (streaming), lưu tin nhắn, tính chi phí
    api/files/              ← xử lý & xem file đính kèm
    actions/                ← server actions (đổi tên, ghim, CRUD trợ lý/prompt/whitelist)
    login/ auth/ setup/
  components/chat/          ← khung chat, ô nhập, chọn model, markdown
  components/layout/        ← sidebar, khung app
  lib/ai/                   ← provider, dịch lỗi sang tiếng Việt, quản lý context dài
  lib/export/               ← xuất .md / .docx
supabase/migrations/        ← SQL tạo bảng, RLS, dữ liệu mẫu
```
