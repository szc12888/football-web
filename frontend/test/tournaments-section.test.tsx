import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TournamentsSection } from "@/components/TournamentsSection";

vi.mock("@/lib/api.client", () => ({
  apiGet: vi.fn(),
}));

import { apiGet } from "@/lib/api.client";

beforeEach(() => {
  vi.mocked(apiGet).mockReset();
});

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
    render(<TournamentsSection />);
    const link = await screen.findByRole("link", { name: /示例超级杯/ });
    expect(link).toHaveAttribute("href", "/tournaments/1");
    expect(screen.getByText(/2026/)).toBeInTheDocument();
  });

  test("AC-16: renders EmptyState when data:[]", async () => {
    vi.mocked(apiGet).mockResolvedValue({ data: [] });
    render(<TournamentsSection />);
    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent("暂无匹配的赛事");
    });
  });

  test("012 AC-02: searching sends q param and filters", async () => {
    const user = userEvent.setup();
    vi.mocked(apiGet).mockResolvedValue({ data: [] });
    render(<TournamentsSection />);
    await waitFor(() => {
      expect(screen.getByRole("status")).toBeInTheDocument();
    });
    await user.type(
      screen.getByRole("searchbox", { name: "搜索赛事" }),
      "世界杯",
    );
    await waitFor(() => {
      const calls = vi.mocked(apiGet).mock.calls.map((c) => String(c[0]));
      expect(
        calls.some((u) => u.includes(`q=${encodeURIComponent("世界杯")}`)),
      ).toBe(true);
    });
  });
});
