import "server-only";
import { APICallError, LoadAPIKeyError, RetryError, StreamProviderError } from "ai";
import { PROVIDER_LABELS, type ModelConfig } from "@/models.config";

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

/**
 * Chuyển lỗi của nhà cung cấp AI thành thông báo tiếng Việt dễ hiểu.
 * Không bao giờ trả về API key hay chi tiết nhạy cảm.
 */
export function toVietnameseError(error: unknown, model: ModelConfig): string {
  const provider = PROVIDER_LABELS[model.provider];

  if (LoadAPIKeyError.isInstance(error)) {
    return `Chưa cấu hình API key cho ${provider}. Báo Chủ tài khoản nhập key ở trang Quản trị → API key.`;
  }

  const { status, message, body } = extract(error);
  const text = `${message} ${body}`.toLowerCase();

  if (text.includes("insufficient_quota") || text.includes("credit balance") || text.includes("billing") || status === 402) {
    return `Tài khoản ${provider} đã hết credit/quota. Báo Chủ tài khoản nạp thêm tiền trên trang quản lý API của hãng.`;
  }
  if (status === 401 || status === 403 || text.includes("invalid x-api-key") || text.includes("api key not valid") || text.includes("incorrect api key")) {
    return `API key của ${provider} không hợp lệ hoặc đã bị thu hồi. Báo Chủ tài khoản kiểm tra lại key ở trang Quản trị → API key.`;
  }
  if (status === 404 || text.includes("model_not_found") || text.includes("not found") && text.includes("model")) {
    return `Model "${model.id}" không tồn tại hoặc tài khoản chưa được dùng model này. Kiểm tra lại model ID ở trang Quản trị → Model.`;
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
