import { describe, test, expect, vi } from "vitest";
import { render } from "@testing-library/react";

// Mock api.server so we control GET /api/tournaments/:id outcomes.
vi.mock("@/lib/api.server", () => ({
  apiGet: vi.fn(),
}));

// Mock next/navigation so `notFound()` is a spy we can assert against (方案 B
// of the task brief). The success-path test also renders the real
// `<MatchListSection>` via <Suspense>; that client component calls
// `useSearchParams`/`useRouter`. To keep this RSC-focused unit test
// self-contained, stub those hooks with no-op stand-ins so MatchListSection
// mounts without a router provider.
vi.mock("next/navigation", () => ({
  notFound: vi.fn(),
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

import { apiGet } from "@/lib/api.server";
import { notFound } from "next/navigation";
import { ApiError } from "@/lib/api-error";

describe("tournaments/[id] page", () => {
  test("AC-18: SSR renders name/year/country + match section", async () => {
    vi.mocked(apiGet).mockResolvedValueOnce({
      data: {
        id: 1,
        name: "示例超级杯",
        year: "2026",
        country: "CN",
        createdAt: "2026-07-01T00:00:00Z",
      },
    });
    const Page = (await import("@/app/tournaments/[id]/page")).default;
    const { container } = render(
      await Page({ params: Promise.resolve({ id: "1" }) }),
    );
    expect(container.textContent).toContain("示例超级杯");
    expect(container.textContent).toContain("2026");
    expect(container.textContent).toContain("CN");
  });

  test("AC-23: 404 response triggers notFound()", async () => {
    vi.mocked(apiGet).mockRejectedValueOnce(
      new ApiError(404, "TOURNAMENT_NOT_FOUND", "赛事不存在"),
    );
    const Page = (await import("@/app/tournaments/[id]/page")).default;
    // In production `notFound()` is `never`; the test mock returns void, so
    // the component's `notFound(); throw err;` block rethrows the ApiError
    // after invoking the spy. Assert the rejection plus the spy call.
    await expect(
      Page({ params: Promise.resolve({ id: "999" }) }),
    ).rejects.toThrow();
    expect(notFound).toHaveBeenCalled();
  });
});
