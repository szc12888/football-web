import "server-only";
import { API_BASE } from "./config";
import { ApiError } from "./api-error";

type CacheOptions = { noStore: true } | { revalidate: number };

export async function apiGet<T>(
  path: string,
  options?: CacheOptions,
): Promise<T> {
  const init: RequestInit = {};
  if (options && "noStore" in options) {
    init.cache = "no-store";
  } else if (options && "revalidate" in options) {
    (init as RequestInit & { next?: { revalidate: number } }).next = {
      revalidate: options.revalidate,
    };
  }
  const res = await fetch(`${API_BASE}${path}`, init);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(
      res.status,
      body?.error?.code,
      body?.error?.message ?? "请求失败",
    );
  }
  return (await res.json()) as T;
}
