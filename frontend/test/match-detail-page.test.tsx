import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/lib/api.server", () => ({ apiGet: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound: vi.fn(),
}));
vi.mock("@/components/FavoriteButton", () => ({
  FavoriteButton: () => null,
}));

import { apiGet } from "@/lib/api.server";
import { notFound } from "next/navigation";
import { ApiError } from "@/lib/api-error";

describe("matches/[id] page", () => {
  test("AC-22: finished match shows both teams, time, badge, score", async () => {
    vi.mocked(apiGet)
      .mockResolvedValueOnce({
        data: {
          id: 1,
          tournamentId: 1,
          homeTeamId: 1,
          awayTeamId: 2,
          kickoffAt: "2026-08-01T10:00:00Z",
          status: "finished",
          homeScore: 2,
          awayScore: 1,
          stage: "Group A",
          round: "1",
          createdAt: "2026-07-01T00:00:00Z",
        },
      })
      .mockResolvedValueOnce({
        data: {
          id: 1,
          name: "红狼",
          shortName: "RED",
          logoUrl: null,
          createdAt: "2026-07-01T00:00:00Z",
        },
      })
      .mockResolvedValueOnce({
        data: {
          id: 2,
          name: "蓝鹰",
          shortName: "BLU",
          logoUrl: null,
          createdAt: "2026-07-01T00:00:00Z",
        },
      });
    const Page = (await import("@/app/matches/[id]/page")).default;
    render(await Page({ params: Promise.resolve({ id: "1" }) }));
    expect(screen.getByText("红狼")).toBeInTheDocument();
    expect(screen.getByText("蓝鹰")).toBeInTheDocument();
    expect(screen.getByText("已结束")).toBeInTheDocument();
    expect(screen.getByLabelText("2 比 1")).toBeInTheDocument();
  });

  test("AC-22: scheduled match hides score", async () => {
    vi.mocked(apiGet)
      .mockResolvedValueOnce({
        data: {
          id: 4,
          tournamentId: 1,
          homeTeamId: 2,
          awayTeamId: 4,
          kickoffAt: "2026-08-05T13:00:00Z",
          status: "scheduled",
          homeScore: null,
          awayScore: null,
          stage: "Group A",
          round: "2",
          createdAt: "2026-07-01T00:00:00Z",
        },
      })
      .mockResolvedValueOnce({
        data: {
          id: 2,
          name: "蓝鹰",
          shortName: "BLU",
          logoUrl: null,
          createdAt: "2026-07-01T00:00:00Z",
        },
      })
      .mockResolvedValueOnce({
        data: {
          id: 4,
          name: "金狮",
          shortName: "GLD",
          logoUrl: null,
          createdAt: "2026-07-01T00:00:00Z",
        },
      });
    const Page = (await import("@/app/matches/[id]/page")).default;
    render(await Page({ params: Promise.resolve({ id: "4" }) }));
    expect(screen.getByText("未开始")).toBeInTheDocument();
    expect(screen.queryByLabelText(/比/)).not.toBeInTheDocument();
  });

  test("AC-23: 404 response triggers notFound", async () => {
    vi.mocked(apiGet).mockRejectedValueOnce(
      new ApiError(404, "MATCH_NOT_FOUND", "比赛不存在"),
    );
    const Page = (await import("@/app/matches/[id]/page")).default;
    await expect(
      Page({ params: Promise.resolve({ id: "999" }) }),
    ).rejects.toThrow();
    expect(notFound).toHaveBeenCalled();
  });
});
