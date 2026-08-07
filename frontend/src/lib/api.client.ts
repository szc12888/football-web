import "client-only";
import { ApiError } from "./api-error";

export async function apiGet<T>(
  path: string,
  options?: { signal?: AbortSignal },
): Promise<T> {
  const res = await fetch(path, { cache: "no-store", signal: options?.signal });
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

export async function apiPost<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    const errors = Array.isArray(errBody?.error?.errors)
      ? errBody.error.errors
      : Array.isArray(errBody?.errors)
        ? errBody.errors
        : undefined;
    throw new ApiError(
      res.status,
      errBody?.error?.code,
      errBody?.error?.message ?? "请求失败",
      errors,
    );
  }
  return (await res.json()) as T;
}

export async function apiPatch<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new ApiError(
      res.status,
      errBody?.error?.code,
      errBody?.error?.message ?? "请求失败",
    );
  }
  return (await res.json()) as T;
}

export async function apiPut<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method: "PUT",
    headers:
      body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new ApiError(
      res.status,
      errBody?.error?.code,
      errBody?.error?.message ?? "请求失败",
    );
  }
  return (await res.json()) as T;
}

export async function apiDelete<T>(path: string): Promise<T> {
  const res = await fetch(path, { method: "DELETE" });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new ApiError(
      res.status,
      errBody?.error?.code,
      errBody?.error?.message ?? "请求失败",
    );
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}
