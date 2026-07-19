import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { TournamentsSection } from "@/components/TournamentsSection";

vi.mock("@/lib/api.server", () => ({
  apiGet: vi.fn(),
}));

import { apiGet } from "@/lib/api.server";

describe("TournamentsSection", () => {
  test("AC-15: renders cards with links when non-empty", async () => {
    vi.mocked(apiGet).mockResolvedValue({
      data: [
        {
          id: 1,
          name: "示例超级杯",
          year: "2026",
          country: "CN",
          createdAt: "2026-07-01T00:00:00Z",
        },
      ],
    });
    const { TournamentsSection } =
      await import("@/components/TournamentsSection");
    render(await TournamentsSection());
    const link = screen.getByRole("link", { name: /示例超级杯/ });
    expect(link).toHaveAttribute("href", "/tournaments/1");
    expect(screen.getByText(/2026/)).toBeInTheDocument();
  });

  test("AC-16: renders EmptyState when data:[]", async () => {
    vi.mocked(apiGet).mockResolvedValue({ data: [] });
    const { TournamentsSection } =
      await import("@/components/TournamentsSection");
    render(await TournamentsSection());
    expect(screen.getByRole("status")).toHaveTextContent("暂无赛事");
  });
});
