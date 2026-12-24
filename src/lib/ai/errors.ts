import "server-only";
import { APICallError, LoadAPIKeyError, RetryError, StreamProviderError } from "ai";
import type { ModelConfig } from "@/models.config";

interface ErrorInfo {
  status?: number;
  message: string;
  body: string;
}

function extract(error: unknown): ErrorInfo {
  if (RetryError.isInstance(error)) return extract(error.lastError);
  if (APICallError.isInstance(error)) {
    return { status: error.statusCode, message: error.message, body: error.responseBody ?? "" };
  }
  if (StreamProviderError.isInstance(error)) {
    return { status: error.statusCode, message: error.message, body: String(error.code ?? "") };
  }
  if (error instanceof Error) return { message: error.message, body: "" };
  return { message: String(error), body: "" };
}

/** Lấy mã máy trong body lỗi: Livecode `{ error, code }`, OpenAI `{ error: { code | type } }`, Anthropic `{ error: { type } }` */
function parseErrorCode(body: string): string | undefined {
  try {
    const j = JSON.parse(body) as { code?: unknown; error?: unknown; type?: unknown };
    if (typeof j.code === "string") return j.code;
    if (j.error && typeof j.error === "object") {
      const e = j.error as { code?: unknown; type?: unknown; status?: unknown };
      if (typeof e.code === "string") return e.code;
      if (typeof e.status === "string") return e.status;
      if (typeof e.type === "string") return e.type;
    }
    if (typeof j.type === "string") return j.type;
  } catch {
    /* body không phải JSON */
  }
  return undefined;
}

export interface ProviderErrorCode {
  /** HTTP status nhà cung cấp trả về (nếu có) */
  status?: number;
  /** Mã máy, vd. upstream_error, rate_limited (chỉ chữ/số/_/-, tối đa 60 ký tự) */
  code?: string;
  /** Tên loại lỗi phía SDK, vd. AI_APICallError, AI_RetryError */
  kind: string;
}

/**
 * Mã lỗi an toàn để ghi log và hiện cho người dùng: CHỈ status + mã máy, không bao giờ kèm câu lỗi gốc
 * (câu lỗi của một số hãng có lộ một phần API key).
 */
export function getProviderErrorCode(error: unknown): ProviderErrorCode {
  const kind = error instanceof Error ? error.name : typeof error;
  const { status, body } = extract(error);
  const raw = parseErrorCode(body) ?? (StreamProviderError.isInstance(error) ? body : undefined);
  const code = raw && /^[\w.-]{1,60}$/.test(raw) ? raw : undefined;
  return { status, code, kind };
}

/**
 * Câu mô tả lỗi của nhà cung cấp — CHỈ để ghi log server, không gửi cho client.
 * Che mọi chuỗi trông giống key/token, cắt tối đa 300 ký tự.
 */
export function getProviderErrorDetail(error: unknown): string {
  const { body } = extract(error);
  let detail = "";
  try {
    const j = JSON.parse(body) as { error?: unknown; message?: unknown };
    if (typeof j.error === "string") detail = j.error;
    else if (j.error && typeof j.error === "object" && typeof (j.error as { message?: unknown }).message === "string")
      detail = (j.error as { message: string }).message;
    else if (typeof j.message === "string") detail = j.message;
  } catch {
    detail = body.replace(/<[^>]*>/g, " ");
  }
  return detail
    .replace(/\b(sk|nx_live|nx_test|key|AIza|pk|rk)[-_][\w-]{6,}/gi, "[đã che]")
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, "[đã che]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}

/** "502 upstream_error" / "524" / "" */
export function formatErrorCode({ status, code }: ProviderErrorCode): string {
  return [status, code].filter(Boolean).join(" ");
}

/**
 * Chuyển lỗi của nhà cung cấp AI thành thông báo tiếng Việt dễ hiểu, kèm mã lỗi thật ở cuối (nếu có).
 * Không bao giờ trả về API key hay chi tiết nhạy cảm.
 */
export function toVietnameseError(error: unknown, model: ModelConfig): string {
  const message = translate(error, model);
  const code = formatErrorCode(getProviderErrorCode(error));
  return code ? `${message} (Mã lỗi: ${code})` : message;
}

function translate(error: unknown, model: ModelConfig): string {
  const provider = model.providerLabel;

  if (LoadAPIKeyError.isInstance(error)) {
    return `Chưa cấu hình API key cho ${provider}. Báo Chủ tài khoản nhập key ở trang Quản trị → API key.`;
  }

  const { status, message, body } = extract(error);
  const text = `${message} ${body}`.toLowerCase();
  const code = parseErrorCode(body);

  // Mã riêng của Livecode (xem Fullreference.md → Errors)
  if (code === "upstream_error") {
    return `Hãng gốc của model ${model.label} đang lỗi nên ${provider} không trả lời được. Bạn chưa bị trừ tiền. Thử lại sau ít phút hoặc đổi model khác.`;
  }
  if (code === "monthly_cap_reached") {
    return `API key ${provider} đã dùng hết hạn mức tháng này. Báo Chủ tài khoản nâng hạn mức hoặc đổi key.`;
  }
  if (code === "tenant_unavailable") {
    return `Tài khoản ${provider} đang bị tạm khoá. Báo Chủ tài khoản liên hệ nhà cung cấp.`;
  }
  if (code === "not_configured") {
    return `${provider} chưa mở chức năng này. Đổi model khác hoặc báo Chủ tài khoản.`;
  }
  if (code === "streaming_unsupported") {
    return `${provider} không hỗ trợ trả chữ dần. Báo Chủ tài khoản sửa kết nối nhà cung cấp thành "Không streaming" (Quản trị).`;
  }
  if (status === 504 || status === 524 || status === 408) {
    return `${provider} chờ quá lâu nên ngắt yêu cầu (câu trả lời dài). Thử lại, chia nhỏ yêu cầu, hoặc đổi sang model nhanh hơn.`;
  }

  if (text.includes("insufficient_quota") || text.includes("credit balance") || text.includes("billing") || status === 402) {
    return `Tài khoản ${provider} đã hết credit/quota. Báo Chủ tài khoản nạp thêm tiền trên trang quản lý API của hãng.`;
  }
  if (status === 401 || status === 403 || text.includes("invalid x-api-key") || text.includes("api key not valid") || text.includes("incorrect api key")) {
    return `API key của ${provider} không hợp lệ hoặc đã bị thu hồi. Báo Chủ tài khoản kiểm tra lại key ở trang Quản trị → API key.`;
  }
  if (status === 404 || text.includes("model_not_found") || text.includes("not found") && text.includes("model")) {
    return `Model "${model.apiModelId}" không tồn tại hoặc tài khoản chưa được dùng model này. Kiểm tra lại model ID ở trang Quản trị → Model.`;
  }
  if (status === 429 || text.includes("rate limit") || text.includes("resource_exhausted")) {
    return `${provider} đang giới hạn tốc độ (quá nhiều yêu cầu). Đợi khoảng 1 phút rồi thử lại.`;
  }
  if (status === 413 || text.includes("context length") || text.includes("too long") || text.includes("maximum context")) {
    return "Nội dung quá dài so với giới hạn của model. Hãy rút gọn tin nhắn/tệp đính kèm hoặc tạo cuộc trò chuyện mới.";
  }
  if (status === 529 || (status !== undefined && status >= 500)) {
    return `Máy chủ ${provider} đang quá tải hoặc gặp sự cố. Vui lòng thử lại sau ít phút.`;
  }
  if (status === 400) {
    if (text.includes("image")) return `Model ${model.label} không xử lý được ảnh đính kèm này.`;
    return `${provider} từ chối yêu cầu (dữ liệu gửi lên không hợp lệ). Thử lại hoặc đổi model khác.`;
  }
  if (text.includes("fetch failed") || text.includes("econnreset") || text.includes("enotfound") || text.includes("timeout")) {
    return `Không kết nối được tới ${provider}. Kiểm tra mạng rồi thử lại.`;
  }
  return `Có lỗi khi gọi ${provider}. Vui lòng thử lại hoặc đổi model khác.`;
}
