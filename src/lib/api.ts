"use client";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public fields: Record<string, string> = {}, public extra: Record<string, unknown> = {}) {
    super(message);
  }
}

export async function api<T = unknown>(method: "GET" | "POST" | "PUT" | "DELETE", url: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method, signal,
      ...(body instanceof FormData ? { body } : body !== undefined ? { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } } : {}),
    });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new ApiError(0, "OFFLINE", "لا يوجد اتصال بالبرنامج. تأكد من أن الجهاز يعمل ومتصل بالشبكة، ثم حاول مرة أخرى.");
  }
  const data = await res.json().catch(() => null);
  if (res.ok) return data as T;
  if (res.status === 401 && !location.pathname.startsWith("/login")) location.assign("/login");
  const { code = "INTERNAL", message = "حدث خطأ غير متوقع", fields, ...extra } = data?.error ?? {};
  throw new ApiError(res.status, code, message, fields, extra);
}
