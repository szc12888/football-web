import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/lib/api.server", () => ({ apiGet: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound: vi.fn(),
}));
vi.mock("@/components/FavoriteButton", () => ({
  FavoriteButton: () => null,
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

import { apiGet } from "@/lib/api.server";
import { notFound } from "next/navigation";
import { ApiError } from "@/lib/api-error";

const redWolf = {
  id: 1,
  name: "红狼",
  shortName: "RED",
  logoUrl: null,
  createdAt: "2026-07-01T00:00:00Z",
  tournaments: [
    { id: 1, name: "示例超级杯", year: "2026", country: "CN", createdAt: "" },
  ],
  players: [
    { id: 1, teamId: 1, name: "阿力", position: "GK", number: 1, createdAt: "" },
    { id: 2, teamId: 1, name: "赵盾", position: "DF", number: 2, createdAt: "" },
  ],
};

const blueEagle = {
  id: 2,
  name: "蓝鹰",
  shortName: "BLU",
  logoUrl: null,
  createdAt: "2026-07-01T00:00:00Z",
  tournaments: [
    { id: 1, name: "示例超级杯", year: "2026", country: "CN", createdAt: "" },
  ],
  players: [],
};

function matchData(overrides: Record<string, unknown> = {}) {
  return {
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
      ...overrides,
    },
  };
}

function formResponse(teamId: number) {
  // 主队：2-1 胜（vs 蓝鹰 finished）; 客队：无 finished 场次
  const data =
    teamId === 1
      ? [
          {
            id: 3,
            tournamentId: 1,
            homeTeamId: 1,
            awayTeamId: 3,
            kickoffAt: "",
            status: "finished",
            homeScore: 2,
            awayScore: 0,
            stage: null,
            round: null,
            createdAt: "",
          },
          {
            id: 5,
            tournamentId: 1,
            homeTeamId: 4,
            awayTeamId: 1,
            kickoffAt: "",
            status: "finished",
            homeScore: 1,
            awayScore: 1,
            stage: null,
            round: null,
            createdAt: "",
          },
        ]
      : [];
  return {
    data,
    pagination: { page: 1, pageSize: 3, total: data.length },
  };
}

function mockDetailFlow(teamOverrides: [Record<string, unknown>, Record<string, unknown>]) {
  vi.mocked(apiGet)
    .mockResolvedValueOnce(matchData())
    .mockResolvedValueOnce({ data: { ...redWolf, ...teamOverrides[0] } })
    .mockResolvedValueOnce({ data: { ...blueEagle, ...teamOverrides[1] } })
    .mockResolvedValueOnce(formResponse(1))
    .mockResolvedValueOnce(formResponse(2));
}

describe("matches/[id] page", () => {
  test("AC-22: finished match shows both teams, time, badge, score", async () => {
    mockDetailFlow([{}, {}]);
    const Page = (await import("@/app/matches/[id]/page")).default;
    render(await Page({ params: Promise.resolve({ id: "1" }) }));
    expect(screen.getAllByText("红狼").length).toBeGreaterThan(0);
    expect(screen.getAllByText("蓝鹰").length).toBeGreaterThan(0);
    expect(screen.getByText("已结束")).toBeInTheDocument();
    expect(screen.getByLabelText("2 比 1")).toBeInTheDocument();
  });

  test("AC-F3: shows team cards with tournaments, form and players", async () => {
    mockDetailFlow([{}, {}]);
    const Page = (await import("@/app/matches/[id]/page")).default;
    render(await Page({ params: Promise.resolve({ id: "1" }) }));
    const teamLinks = screen.getAllByRole("link", { name: /红狼/ });
    expect(teamLinks.some((l) => l.getAttribute("href") === "/teams/1")).toBe(
      true,
    );
    expect(screen.getAllByText("示例超级杯 · 2026").length).toBeGreaterThan(0);
    expect(screen.getAllByText("近期战绩").length).toBeGreaterThan(0);
    expect(screen.getByText("胜")).toBeInTheDocument();
    expect(screen.getByText("平")).toBeInTheDocument();
    expect(screen.getByText("阿力")).toBeInTheDocument();
  });

  test("AC-F3: empty players shows placeholder", async () => {
    mockDetailFlow([{}, {}]);
    const Page = (await import("@/app/matches/[id]/page")).default;
    render(await Page({ params: Promise.resolve({ id: "1" }) }));
    expect(screen.getByText("暂无球员数据")).toBeInTheDocument();
  });

  test("AC-22: scheduled match hides score", async () => {
    vi.mocked(apiGet)
      .mockResolvedValueOnce(
        matchData({ id: 4, homeTeamId: 2, awayTeamId: 4, status: "scheduled", homeScore: null, awayScore: null }),
      )
      .mockResolvedValueOnce({ data: blueEagle })
      .mockResolvedValueOnce({
        data: { id: 4, name: "金狮", shortName: "GLD", logoUrl: null, createdAt: "", tournaments: [], players: [] },
      })
      .mockResolvedValueOnce(formResponse(2))
      .mockResolvedValueOnce(formResponse(4));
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
