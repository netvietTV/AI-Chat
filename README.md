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
4. Tiếp tục với [supabase/migrations/0003_open_signup_keys_models.sql](supabase/migrations/0003_open_signup_keys_models.sql) (mở đăng ký tự do, bảng API key và bảng model).
5. Rồi [supabase/migrations/0004_custom_providers.sql](supabase/migrations/0004_custom_providers.sql) (nhà cung cấp bên thứ 3 như Livecode) và [0005_custom_provider_image_format.sql](supabase/migrations/0005_custom_provider_image_format.sql) (kiểu gửi ảnh), [0006_personal_ai.sql](supabase/migrations/0006_personal_ai.sql) (API key + model riêng cho từng người), [0007_media_studio.sql](supabase/migrations/0007_media_studio.sql) (Studio tạo ảnh, video, âm thanh).

### 2.3 Đặt tài khoản Chủ (BẮT BUỘC)
App có 2 cấp quyền:

| Vai trò | Được làm gì |
|---|---|
| **Chủ** | Mọi thứ của Thành viên + nhập API key, thêm/đặt tên/bật tắt model, chia sẻ trợ lý & prompt cho cả team, xem danh sách thành viên |
| **Thành viên** | Ai cũng tự đăng ký được. Chat, dùng trợ lý/prompt chung, tạo trợ lý/prompt riêng, tự thêm API key + model **riêng** ở trang **AI của tôi** |

Chạy trong SQL Editor (đổi thành email của bạn, **viết thường**) — **trước khi** chia sẻ link app cho người khác:

```sql
insert into public.allowed_emails (email, role) values ('ban@congty.vn', 'admin');
```

> Vì ai cũng đăng ký được, hãy tự đăng ký email Chủ ngay sau bước này (và giữ bật **Confirm email**) để không ai khác dùng email đó trước bạn.

### 2.4 Cấu hình đăng nhập
1. **Authentication → URL Configuration**:
   - **Site URL**: `http://localhost:3000` (khi deploy thì đổi thành domain Vercel).
   - **Redirect URLs** → Add: `http://localhost:3000/**` (sau này thêm `https://<domain>/**`). Cần có cả `/auth/callback` (xác nhận đăng ký) và `/auth/confirm` (quên mật khẩu) — dùng `/**` là đủ cả hai.
2. **Đăng nhập bằng email**: mặc định đã bật. Supabase sẽ gửi email xác nhận khi đăng ký. Nếu muốn bỏ bước xác nhận (team nội bộ): **Authentication → Sign In / Providers → Email** → tắt **Confirm email**.
3. **Quên mật khẩu / đổi mật khẩu**:
   - Luồng: trang đăng nhập → **Quên mật khẩu?** → nhập email → email chứa link `/auth/confirm?token_hash=…` → bấm **Tiếp tục đặt mật khẩu mới** → trang `/reset-password` → đặt mật khẩu mới → vào app, các thiết bị khác bị đăng xuất. Link mở trên máy/trình duyệt nào cũng được, dùng 1 lần, hết hạn sau 1 giờ. Gửi lại email được sau 60 giây.
   - **Bắt buộc đổi mẫu email** (nếu không, link trong email vẫn là kiểu cũ, chỉ chạy trên đúng trình duyệt đã bấm gửi): **Authentication → Emails → Templates → Reset Password** → Subject: `Đặt lại mật khẩu NetViet AI Studio` → Body (chế độ Source): dán toàn bộ nội dung file `supabase/templates/recovery.html` → **Save**.
   - **Nên cấu hình SMTP riêng**: email mặc định của Supabase chỉ gửi ~2 email/giờ và **chỉ gửi tới email thành viên của tổ chức Supabase** — người dùng khác sẽ không nhận được email quên mật khẩu/xác nhận. Vào **Authentication → Emails → SMTP Settings** → bật **Enable Custom SMTP**, điền thông tin SMTP (vd. Resend: host `smtp.resend.com`, port `465`, user `resend`, password = API key Resend; hoặc Gmail: host `smtp.gmail.com`, port `465`, user = địa chỉ Gmail, password = *App password* 16 ký tự tạo ở myaccount.google.com → Bảo mật → Mật khẩu ứng dụng).
   - Trang `/reset-password` chỉ vào được ngay sau khi bấm link trong email (15 phút). Đã đăng nhập mà muốn đổi mật khẩu: bấm biểu tượng 🔑 ở góc dưới thanh bên (trang **Tài khoản**, `/account`) → nhập mật khẩu hiện tại + mật khẩu mới.
4. App **không dùng đăng nhập Google** (đã bỏ nút). Có thể tắt hẳn ở **Authentication → Sign In / Providers → Google**.

## 3. Điền biến môi trường

1. Copy file `.env.example` thành `.env.local` (cùng thư mục).
2. Supabase → **Project Settings → API Keys**:
   - `NEXT_PUBLIC_SUPABASE_URL` = Project URL (dạng `https://xxxx.supabase.co`, xem ở **Project Settings → Data API**).
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` = **Publishable key** (`sb_publishable_...`). Project cũ chỉ có *anon public key* thì dán key đó vào cũng được.
3. `APP_ENCRYPTION_KEY` = một chuỗi ngẫu nhiên dài, dùng để mã hoá API key AI khi lưu. Tạo bằng lệnh:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   ```
   Giữ bí mật và **không đổi** sau khi đã lưu API key (đổi thì phải nhập lại key).
4. API key AI: nhập trong app, xem [mục 5](#5-thêm-api-key-ai-và-model). Chưa có key vẫn chạy được app, chỉ là chưa chat được.

> ⚠️ Tuyệt đối **không** dán `service_role` / `secret key` của Supabase vào app — app không cần đến nó.

## 4. Chạy thử

```bash
npm run dev
```

Mở <http://localhost:3000> → trang đăng nhập → tab **Đăng ký** bằng email Chủ đã thêm ở bước 2.3 → (xác nhận email nếu có) → vào app.

Lệnh kiểm tra chất lượng (chạy trước mỗi lần commit):

```bash
npm run typecheck   # kiểm tra kiểu TypeScript
npm run lint        # kiểm tra code
npm run build       # build bản production
```

## 5. Thêm API key AI và model

> Gói ChatGPT Plus / Claude Pro **không** bao gồm API. Phải tạo API key riêng và nạp credit (trả theo token).

| Hãng | Lấy key ở đâu |
|---|---|
| Anthropic (Claude) | <https://console.anthropic.com> → API Keys |
| OpenAI (GPT) | <https://platform.openai.com/api-keys> |
| Google (Gemini) | <https://aistudio.google.com/apikey> |

### Nhập API key — trong app
Đăng nhập bằng tài khoản Chủ → sidebar **Quản trị** → tab **API key** → dán key vào ô của hãng → **Lưu key**. Có hiệu lực ngay, không cần chạy lại server.

- Key được mã hoá (AES-256-GCM) bằng `APP_ENCRYPTION_KEY` rồi mới lưu database. Database chỉ giữ bản mã; chỉ server giải mã lúc gọi AI.
- Sau khi lưu, app chỉ hiện 4 ký tự cuối. Muốn đổi key thì dán key mới đè lên.
- Dự phòng: vẫn có thể đặt key bằng biến môi trường `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`. Key nhập trong app được ưu tiên.

### Nhà cung cấp bên thứ 3 (VD Livecode)
Bên trung gian có API kiểu OpenAI (`POST <Base URL>/chat/completions`). **Quản trị → API key → Nhà cung cấp khác → Thêm nhà cung cấp**:
- **Tên**: hiện làm nhóm trong menu chọn model (VD `Livecode`).
- **Base URL**: phần trước `/chat/completions` (Livecode: xem trong trang tài liệu API của Livecode).
- **API key**: key họ cấp (Livecode: `nx_live_…`), lưu mã hoá như key chính hãng.
- **Hỗ trợ streaming**: tắt nếu họ không hỗ trợ — khi đó câu trả lời hiện ra một lần khi AI viết xong (Nút Stop vẫn dùng được). Livecode hiện **chưa** hỗ trợ streaming.

Sau đó vào tab **Model → Thêm model**, ô *Nhà cung cấp* chọn tên vừa tạo, *Model ID* điền đúng tên model của họ (VD `claude-haiku-5-5`).
Nếu nhà cung cấp trả chi phí thật mỗi lần gọi (Livecode: `charge_usd`) thì app dùng số đó; không có thì tính theo giá bạn điền.

- **Kiểu gửi ảnh**: Livecode chỉ nhận ảnh dạng Anthropic (`"type": "image"`) dù endpoint là kiểu OpenAI → chọn *Kiểu Anthropic*. Nhà cung cấp khác thường dùng *Kiểu OpenAI*. Chọn sai thì model báo lỗi hoặc trả lời như không thấy ảnh.

### API key + model riêng của từng người — trang **AI của tôi**
Mọi người (kể cả Chủ) vào sidebar **AI của tôi**:
1. **Thêm nhà cung cấp**: chọn *Loại* — Anthropic / OpenAI / Google (chỉ cần dán key) hoặc *Bên thứ 3* (thêm Base URL, streaming, kiểu gửi ảnh như Livecode) → dán API key → Lưu.
2. **Thêm model**: chọn nhà cung cấp vừa tạo, điền Model ID + tên hiển thị.

Model riêng hiện trong menu chọn model với nhóm *“Tên (riêng)”*, **chỉ người đó thấy** và **tính tiền vào key của họ**. Model chung của Chủ vẫn dùng bình thường. Model riêng chỉ được dùng key riêng của chính người đó (không dùng được key chung của Chủ) — database chặn việc này.

### Thêm / đặt tên model — trong app
**Quản trị → Model → Thêm model**, điền:
- **Tên hiển thị**: đặt tuỳ ý (VD “Claude viết kịch bản”) — thành viên thấy tên này.
- **Nhà cung cấp** và **Model ID**: ID phải đúng chính tả trên trang docs của hãng / nhà cung cấp ([Claude](https://docs.claude.com/en/docs/about-claude/models), [OpenAI](https://platform.openai.com/docs/models), [Gemini](https://ai.google.dev/gemini-api/docs/models)).
- Context window, max output, giá input/output (USD / 1 triệu token) → dùng để tính chi phí mỗi tin.
- Công tắc: **Bật** (thành viên chọn được), **Mặc định** (model chọn sẵn khi chat mới), **Nhận ảnh**, **Nhận temperature** (Claude 5.x: tắt — gửi sẽ lỗi).

App không tạo sẵn model nào — thêm model nào thì chỉ model đó hiện cho thành viên. Model thiếu API key hiện chữ đỏ trong menu chọn model và không chọn được.

**Đồng bộ giá & model (nhà cung cấp kiểu Livecode):** **Quản trị → Model → Đồng bộ giá & model** → app lấy danh sách model chat + giá theo tài khoản từ `GET /models` và hiện bảng xem trước:
- *Model đang dùng có giá thay đổi*: giá cũ (gạch ngang) → giá mới (đỏ = tăng, xanh = giảm). Tick **Cập nhật theo giá mới**.
- *Model mới chưa có trong app*: tick model muốn thêm (thêm vào là bật ngay cho team; tên hiển thị, Nhận ảnh, temperature sửa lại được trong form).
- *Nhà cung cấp không còn bán*: chỉ báo, không tự xoá — nên tắt model đó.
- Bấm **Áp dụng**. Chưa bấm thì không có gì thay đổi. Nên làm mỗi khi nhà cung cấp báo đổi giá.
- Nếu hiện khung vàng “Không đọc được giá”: bấm **Chép dữ liệu** gửi cho người phát triển.

### Studio — tạo ảnh, video, giọng đọc, nhạc
Dùng chung API key của nhà cung cấp bên thứ 3 kiểu Livecode (có `POST /generations`). Chủ vào **Quản trị → Media**:
1. Xem **số dư**, **chi tiêu tháng** và **hạn mức tháng của key** (hạn mức đặt trong trang quản trị của Livecode — app không tự giới hạn từng người).
2. Bấm **Thêm model** → lọc theo Ảnh / Video / Giọng đọc / Nhạc / SFX, tìm (VD `seedance`, `kling`, `veo`) → tick → **Thêm**. Giá hiển thị là giá theo tài khoản.
3. Công tắc **Bật/Tắt** để ẩn/hiện model với thành viên. **Cập nhật giá** lấy lại giá + tuỳ chọn mới nhất.

Thành viên vào sidebar **Studio**: chọn loại → model → nhập prompt → chọn tuỳ chọn (tỉ lệ, chất lượng, thời lượng…) → thêm ảnh tham chiếu nếu cần → **Tạo**.
- Kết quả hiện ở cột phải, tự cập nhật (ảnh vài giây – vài phút, video 1–5 phút). Đóng trang giữa chừng không sao — mở lại sẽ tiếp tục.
- Mặc định chỉ người tạo thấy; nút **Chia sẻ** đưa kết quả vào tab **Team chia sẻ**.
- Ảnh tham chiếu lưu riêng tư trên Supabase; app chỉ đưa cho nhà cung cấp **link tạm 1 giờ**.
- Tạo thất bại / hết thời gian chờ thì nhà cung cấp **không trừ tiền**.

## 6. Kiểm tra từng tính năng

Làm lần lượt — mục nào không đúng như mô tả thì chụp màn hình/copy nguyên văn thông báo lỗi gửi lại.

**Đăng nhập & phân quyền**
- [ ] Đăng nhập email Chủ → sidebar có mục **Quản trị**, dưới tên hiện “Chủ”.
- [ ] Mở cửa sổ ẩn danh → đăng ký bằng một email khác → vào được app, dưới tên hiện “Thành viên”, **không** có mục Quản trị; gõ thẳng `/admin` cũng bị đưa về trang chủ.
- [ ] Quản trị → **API key** → dán key Anthropic → Lưu → hiện “Đã lưu ••••abcd”.
- [ ] Quản trị → **Model** → Thêm model (đặt tên tuỳ ý) → mở trang chat, model mới có trong menu chọn model. Tắt công tắc **Bật** → model biến mất khỏi menu.
- [ ] Quản trị → **Thành viên** → thấy danh sách người đã đăng ký.

**Chat** (cần đã nhập API key Anthropic)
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
- [ ] Thành viên tạo trợ lý riêng được, không có công tắc “Chia sẻ cho cả team”. Chủ thì có.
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
   - Mở **Environment Variables**, thêm đủ các biến như trong `.env.local` (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `APP_ENCRYPTION_KEY` — **phải giống hệt** máy local nếu dùng chung database, `CHAT_RATE_LIMIT_PER_MINUTE`; các biến API key AI là tuỳ chọn).
   - Bấm **Deploy**, đợi 1–3 phút → nhận domain dạng `https://netviet-ai-studio.vercel.app`.
3. **Báo domain mới cho Supabase**: **Authentication → URL Configuration**
   - **Site URL** = domain Vercel.
   - **Redirect URLs** thêm `https://<domain>/**`.
4. **Thử lại** đăng nhập + chat trên domain thật.
5. Về sau: mỗi lần `git push` lên nhánh `main`, Vercel tự deploy lại. Đổi biến môi trường trên Vercel thì phải **Redeploy** (Deployments → ⋯ → Redeploy) mới có hiệu lực.

> Gói Vercel Hobby giới hạn thời gian chạy mỗi request. Câu trả lời rất dài có thể bị cắt — khi đó cần gói Pro (route `/api/chat` đã đặt `maxDuration = 300` giây).

## 8. Bảo mật — đã rà soát những gì

- **API key AI chỉ nằm ở server**: lưu mã hoá trong bảng `provider_keys` (chỉ Chủ đọc/ghi được), giải mã trong `src/lib/ai/providers.ts` + `src/lib/crypto.ts` (có `import "server-only"` — nếu lỡ import vào code trình duyệt, build sẽ báo lỗi). Thành viên gọi được hàm `get_provider_keys` nhưng chỉ nhận bản mã, không có `APP_ENCRYPTION_KEY` thì vô dụng. Trang Quản trị chỉ nhận 4 ký tự cuối. Danh sách model gửi xuống trình duyệt không chứa key. Log lỗi chỉ ghi tên hãng/model + thông báo đã dịch, không ghi key hay nội dung request.
- **Không dùng `service_role` key**: mọi truy vấn chạy bằng phiên đăng nhập của chính user → **RLS** của Postgres quyết định ai thấy gì:
  - Hội thoại, tin nhắn, file: chỉ chủ sở hữu.
  - Trợ lý, prompt: thấy cái của mình + cái được chia sẻ; chỉ **Chủ** được chia sẻ/sửa đồ chia sẻ.
  - Model (`ai_models`) và nhà cung cấp (`custom_providers`): `owner_id` rỗng = dùng chung (mọi người đọc model, chỉ Chủ sửa); có `owner_id` = riêng của người đó (chỉ họ thấy/sửa). Model riêng bắt buộc dùng kết nối riêng của cùng người. Key luôn là bản mã; hàm `get_custom_provider_secrets` chỉ trả kết nối chung + của chính mình.
  - API key hãng dùng chung (`provider_keys`), danh sách Chủ (`allowed_emails`): chỉ Chủ.
  - File đính kèm: bucket Storage riêng tư, mỗi user chỉ đọc/ghi thư mục `<user_id>/` của mình; xem file qua link ký tạm 10 phút.
- **Đăng ký tự do**: ai cũng tạo được tài khoản Thành viên; quyền Chủ chỉ có khi email nằm trong `allowed_emails` với role `admin` (chỉ thêm được bằng SQL Editor hoặc bởi chính Chủ).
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
| Đăng nhập email Chủ mà không thấy mục Quản trị | Email trong bảng `allowed_emails` phải **viết thường**, trùng khớp tuyệt đối, role = `admin`. |
| Quản trị → API key báo “chưa có APP_ENCRYPTION_KEY” | Thêm biến này vào `.env.local` (hoặc Vercel) rồi chạy lại server / Redeploy. |
| Bấm link quên mật khẩu bị báo “Link … đã hết hạn” | Link chỉ dùng 1 lần, hết hạn sau 1 giờ. Kiểm tra đã dán mẫu email `supabase/templates/recovery.html` và Redirect URLs có `https://<domain>/**`. Gửi lại link. |
| Model hiện “Chưa có API key của hãng này” | Chủ vào Quản trị → API key nhập key của hãng đó. |
| “API key … không hợp lệ” / “hết credit” | Kiểm tra key trên trang của hãng, nạp thêm credit. |
| “Model … không tồn tại” | Model ID ở Quản trị → Model gõ sai, hoặc tài khoản API chưa có quyền dùng model đó. |
| Không trích được chữ từ PDF | PDF dạng ảnh scan — gửi dưới dạng ảnh (chụp màn hình trang) thay vì PDF. |

Khi nhờ AI sửa lỗi: **dán nguyên văn** thông báo lỗi (trong terminal hoặc F12 → Console).

## 10. Cấu trúc thư mục

```
src/
  models.config.ts          ← kiểu dữ liệu model + tính chi phí (danh sách model nằm trong DB)
  proxy.ts                  ← làm mới phiên đăng nhập, chặn người chưa đăng nhập
  app/
    (app)/                  ← các trang sau khi đăng nhập
      page.tsx              ← chat mới
      c/[id]/page.tsx       ← 1 cuộc trò chuyện
      assistants/ prompts/ admin/
    api/chat/route.ts       ← gọi AI (streaming), lưu tin nhắn, tính chi phí
    api/files/              ← xử lý & xem file đính kèm
    actions/                ← server actions (đổi tên, ghim, CRUD trợ lý/prompt, API key, model)
    login/ auth/ setup/
  components/chat/          ← khung chat, ô nhập, chọn model, markdown
  components/layout/        ← sidebar, khung app
  lib/ai/                   ← provider, dịch lỗi sang tiếng Việt, quản lý context dài
  lib/export/               ← xuất .md / .docx
supabase/migrations/        ← SQL tạo bảng, RLS, dữ liệu mẫu
```
