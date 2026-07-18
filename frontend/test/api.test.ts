import { describe, test, expect, vi, beforeEach } from "vitest";

// server-only throws when imported outside a react-server condition (i.e. in
// jsdom). Mock it as a no-op so dynamic import("@/lib/api.server") works.
vi.mock("server-only", () => ({}));

import { ApiError } from "@/lib/api-error";

describe("ApiError", () => {
  test("carries status/code/message", () => {
    const e = new ApiError(404, "TOURNAMENT_NOT_FOUND", "赛事不存在");
    expect(e.status).toBe(404);
    expect(e.code).toBe("TOURNAMENT_NOT_FOUND");
    expect(e.message).toBe("赛事不存在");
    expect(e instanceof Error).toBe(true);
  });
});

describe("api.client apiGet", () => {
  beforeEach(() => vi.unstubAllGlobals());

  test("returns parsed body on 200", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ data: { id: 1 } }), { status: 200 }),
      ),
    );
    const { apiGet } = await import("@/lib/api.client");
    const r = await apiGet<{ data: { id: number } }>("/api/tournaments/1");
    expect(r.data.id).toBe(1);
  });

  test("throws ApiError on 404 with envelope body", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              error: { code: "X_NOT_FOUND", message: "不存在" },
            }),
            { status: 404 },
          ),
      ),
    );
    const { apiGet } = await import("@/lib/api.client");
    await expect(apiGet("/api/x/1")).rejects.toMatchObject({
      status: 404,
      code: "X_NOT_FOUND",
    });
  });

  test("throws ApiError on non-JSON body", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("not json", { status: 500 })),
    );
    const { apiGet } = await import("@/lib/api.client");
    await expect(apiGet("/api/x")).rejects.toMatchObject({ status: 500 });
  });
});

describe("api.server apiGet CacheOptions type safety", () => {
  test("compiles when only noStore passed", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 200 })),
    );
    const { apiGet } = await import("@/lib/api.server");
    await expect(apiGet("/api/matches", { noStore: true })).resolves.toEqual(
      {},
    );
  });

  test("compiles when only revalidate passed", async () => {
    const calls: RequestInit[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_u: string, init?: RequestInit) => {
        calls.push(init ?? {});
        return new Response("{}", { status: 200 });
      }),
    );
    const { apiGet } = await import("@/lib/api.server");
    await apiGet("/api/tournaments", { revalidate: 60 });
    expect(calls[0]).toMatchObject({ next: { revalidate: 60 } });
  });
});
