import { describe, it, expect, vi, afterEach } from "vitest";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("apiPut / apiDelete", () => {
  it("apiPut 发 PUT 请求并解析 200 JSON", async () => {
    const mock = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ data: { id: 1 } }),
    } as unknown as Response);
    const { apiPut } = await import("@/lib/api.client");
    const result = await apiPut<{ data: { id: number } }>(
      "/api/me/favorites/match/1",
    );
    expect(result).toEqual({ data: { id: 1 } });
    const [url, init] = mock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/me/favorites/match/1");
    expect(init.method).toBe("PUT");
  });

  it("apiDelete 204 返回 undefined", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 204,
      json: async () => {
        throw new SyntaxError("empty body");
      },
    } as unknown as Response);
    const { apiDelete } = await import("@/lib/api.client");
    const result = await apiDelete("/api/me/favorites/match/1");
    expect(result).toBeUndefined();
  });

  it("apiPut 非 2xx 抛 ApiError", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({
        error: { code: "FAVORITE_TARGET_NOT_FOUND", message: "目标不存在" },
      }),
    } as unknown as Response);
    const { apiPut } = await import("@/lib/api.client");
    await expect(apiPut("/api/me/favorites/match/99999")).rejects.toMatchObject(
      {
        status: 404,
        code: "FAVORITE_TARGET_NOT_FOUND",
      },
    );
  });
});
