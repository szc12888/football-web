import "client-only";
import { ApiError } from "./api-error";

export async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(path, { cache: "no-store" });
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
