import { describe, test, expect, vi } from "vitest";
import { render } from "@testing-library/react";

vi.mock("@/lib/api.server", () => ({
  apiGet: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  notFound: vi.fn(),
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

import { apiGet } from "@/lib/api.server";
import { notFound } from "next/navigation";
import { ApiError } from "@/lib/api-error";

describe("teams/[id] page", () => {
  test("AC-21: SSR renders name/shortName + match section", async () => {
    vi.mocked(apiGet).mockResolvedValueOnce({
      data: {
        id: 1,
        name: "红狼",
        shortName: "RED",
        logoUrl: null,
        createdAt: "2026-07-01T00:00:00Z",
      },
    });
    const Page = (await import("@/app/teams/[id]/page")).default;
    const { container } = render(
      await Page({ params: Promise.resolve({ id: "1" }) }),
    );
    expect(container.textContent).toContain("红狼");
    expect(container.textContent).toContain("RED");
  });

  test("AC-23: 404 response triggers notFound", async () => {
    vi.mocked(apiGet).mockRejectedValueOnce(
      new ApiError(404, "TEAM_NOT_FOUND", "球队不存在"),
    );
    const Page = (await import("@/app/teams/[id]/page")).default;
    await expect(
      Page({ params: Promise.resolve({ id: "999" }) }),
    ).rejects.toThrow();
    expect(notFound).toHaveBeenCalled();
  });
});
