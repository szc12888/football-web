import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/lib/api.server", () => ({ apiGet: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound: vi.fn(),
}));
vi.mock("@/components/FavoriteButton", () => ({
  FavoriteButton: () => null,
}));
vi.mock("@/components/PredictSection", () => ({
  PredictSection: () => null,
}));
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
  }: {
    href: string;
    children: React.ReactNode;
  }) => <a href={href}>{children}</a>,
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
    {
      tournamentId: 1,
      tournamentName: "示例超级杯",
      players: [
        {
          id: 1,
          tournamentId: 1,
          teamId: 1,
          name: "阿力",
          position: "GK",
          number: 1,
          isStarter: true,
          createdAt: "",
        },
        {
          id: 2,
          tournamentId: 1,
          teamId: 1,
          name: "赵盾",
          position: "DF",
          number: 2,
          isStarter: false,
          createdAt: "",
        },
      ],
    },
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
  // 主队：3 场完赛（逆时序返回——后端按 kickoff ASC，需前端降序取最近 3 场）
  const data =
    teamId === 1
      ? [
          {
            id: 2,
            tournamentId: 1,
            homeTeamId: 1,
            awayTeamId: 3,
            kickoffAt: "2026-07-01T10:00:00Z",
            status: "finished",
            homeScore: 2,
            awayScore: 0,
            stage: null,
            round: null,
            createdAt: "",
          },
          {
            id: 4,
            tournamentId: 1,
            homeTeamId: 4,
            awayTeamId: 1,
            kickoffAt: "2026-07-10T10:00:00Z",
            status: "finished",
            homeScore: 1,
            awayScore: 1,
            stage: null,
            round: null,
            createdAt: "",
          },
          {
            id: 6,
            tournamentId: 1,
            homeTeamId: 1,
            awayTeamId: 4,
            kickoffAt: "2026-07-20T10:00:00Z",
            status: "finished",
            homeScore: 0,
            awayScore: 1,
            stage: null,
            round: null,
            createdAt: "",
          },
        ]
      : [];
  return {
    data,
    pagination: { page: 1, pageSize: 100, total: data.length },
  };
}

function starterPlayer(
  id: number,
  teamId: number,
  position: "GK" | "DF" | "MF" | "FW",
  number: number,
) {
  return {
    id,
    teamId,
    name: `球员${id}`,
    position,
    number,
    isStarter: true,
    createdAt: "",
  };
}

function lineupResponse(starters: unknown[] = [], matchStatus = "finished") {
  return { data: { starters, matchStatus } };
}

function mockDetailFlow(
  teamOverrides: [Record<string, unknown>, Record<string, unknown>],
  lineupOverrides?: { starters?: unknown[]; matchStatus?: string },
) {
  vi.mocked(apiGet)
    .mockResolvedValueOnce(matchData())
    .mockResolvedValueOnce({ data: { ...redWolf, ...teamOverrides[0] } })
    .mockResolvedValueOnce({ data: { ...blueEagle, ...teamOverrides[1] } })
    .mockResolvedValueOnce(formResponse(1))
    .mockResolvedValueOnce(formResponse(2))
    .mockResolvedValueOnce(
      lineupResponse(
        lineupOverrides?.starters ?? [],
        lineupOverrides?.matchStatus,
      ),
    );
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
    expect(screen.getByText("阿力")).toBeInTheDocument();
  });

  test("AC-F3: form shows most recent 3 matches in descending order", async () => {
    mockDetailFlow([{}, {}]);
    const Page = (await import("@/app/matches/[id]/page")).default;
    render(await Page({ params: Promise.resolve({ id: "1" }) }));
    const card = screen.getAllByText("近期战绩")[0].closest("section")!;
    // 战绩徽章现为可点击链接（跳转对应比赛详情）
    const badges = Array.from(card.querySelectorAll("a")).filter((s) =>
      ["胜", "平", "负"].includes(s.textContent ?? ""),
    );
    expect(badges.map((b) => b.textContent)).toEqual(["负", "平", "胜"]);
  });

  test("AC-F3: away team shows empty form placeholder", async () => {
    mockDetailFlow([{}, {}]);
    const Page = (await import("@/app/matches/[id]/page")).default;
    render(await Page({ params: Promise.resolve({ id: "1" }) }));
    const cards = screen.getAllByText("近期战绩");
    expect(cards.length).toBe(2);
    expect(screen.getAllByText("暂无完赛记录").length).toBe(1);
  });

  test("BOUNDARY: team response missing players/tournaments does not crash", async () => {
    const { players: _p, tournaments: _t, ...legacyHome } = redWolf;
    const { players: _p2, tournaments: _t2, ...legacyAway } = blueEagle;
    vi.mocked(apiGet)
      .mockResolvedValueOnce(matchData())
      .mockResolvedValueOnce({ data: legacyHome })
      .mockResolvedValueOnce({ data: legacyAway })
      .mockResolvedValueOnce(formResponse(1))
      .mockResolvedValueOnce(formResponse(2))
      .mockResolvedValueOnce(lineupResponse());
    const Page = (await import("@/app/matches/[id]/page")).default;
    const { container } = render(
      await Page({ params: Promise.resolve({ id: "1" }) }),
    );
    expect(container.textContent).toContain("红狼");
    expect(screen.getAllByText("该赛事暂无球员名单").length).toBe(2);
    expect(screen.getAllByText("暂无完赛记录").length).toBe(1);
  });

  test("BOUNDARY: team response missing name does not crash", async () => {
    const { name: _n, ...noNameHome } = redWolf;
    const { name: _n2, ...noNameAway } = blueEagle;
    vi.mocked(apiGet)
      .mockResolvedValueOnce(matchData())
      .mockResolvedValueOnce({ data: noNameHome })
      .mockResolvedValueOnce({ data: noNameAway })
      .mockResolvedValueOnce(formResponse(1))
      .mockResolvedValueOnce(formResponse(2))
      .mockResolvedValueOnce(lineupResponse());
    const Page = (await import("@/app/matches/[id]/page")).default;
    const { container } = render(
      await Page({ params: Promise.resolve({ id: "1" }) }),
    );
    expect(container.textContent).not.toContain("undefined");
    expect(screen.getByLabelText("2 比 1")).toBeInTheDocument();
  });

  test("AC-10: 球队卡名单取该场比赛赛事的球员分组", async () => {
    vi.mocked(apiGet)
      .mockResolvedValueOnce(matchData())
      .mockResolvedValueOnce({
        data: {
          ...redWolf,
          players: [
            ...redWolf.players,
            {
              tournamentId: 99,
              tournamentName: "其他赛事",
              players: [
                {
                  id: 50,
                  tournamentId: 99,
                  teamId: 1,
                  name: "外赛事球员",
                  position: "MF",
                  number: 7,
                  isStarter: true,
                  createdAt: "",
                },
              ],
            },
          ],
        },
      })
      .mockResolvedValueOnce({ data: blueEagle })
      .mockResolvedValueOnce(formResponse(1))
      .mockResolvedValueOnce(formResponse(2))
      .mockResolvedValueOnce(lineupResponse());
    const Page = (await import("@/app/matches/[id]/page")).default;
    render(await Page({ params: Promise.resolve({ id: "1" }) }));
    // 该赛事（tournamentId=1）名单球员显示
    expect(screen.getByText("阿力")).toBeInTheDocument();
    // 其他赛事分组不显示
    expect(screen.queryByText("外赛事球员")).not.toBeInTheDocument();
  });

  test("AC-F3: empty players shows placeholder", async () => {
    mockDetailFlow([{}, {}]);
    const Page = (await import("@/app/matches/[id]/page")).default;
    render(await Page({ params: Promise.resolve({ id: "1" }) }));
    expect(screen.getByText("该赛事暂无球员名单")).toBeInTheDocument();
  });

  test("AC-22: scheduled match hides score", async () => {
    vi.mocked(apiGet)
      .mockResolvedValueOnce(
        matchData({
          id: 4,
          homeTeamId: 2,
          awayTeamId: 4,
          status: "scheduled",
          kickoffAt: "2026-08-20T13:00:00Z",
          homeScore: null,
          awayScore: null,
        }),
      )
      .mockResolvedValueOnce({ data: blueEagle })
      .mockResolvedValueOnce({
        data: {
          id: 4,
          name: "金狮",
          shortName: "GLD",
          logoUrl: null,
          createdAt: "",
          tournaments: [],
          players: [],
        },
      })
      .mockResolvedValueOnce(formResponse(2))
      .mockResolvedValueOnce(formResponse(4))
      .mockResolvedValueOnce(lineupResponse(undefined, "scheduled"));
    const Page = (await import("@/app/matches/[id]/page")).default;
    render(await Page({ params: Promise.resolve({ id: "4" }) }));
    expect(screen.getByText("未开始")).toBeInTheDocument();
    expect(screen.queryByLabelText(/^\d+ 比 \d+$/)).not.toBeInTheDocument();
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

describe("019a player links", () => {
  test("019a: 该场首发与名单球员链接到 /players/{id}", async () => {
    const homeStarters = Array.from({ length: 11 }, (_, i) =>
      starterPlayer(101 + i, 1, "MF", i + 1),
    );
    mockDetailFlow([{}, {}], { starters: homeStarters });
    const Page = (await import("@/app/matches/[id]/page")).default;
    render(await Page({ params: Promise.resolve({ id: "1" }) }));
    // 该场首发区球员
    expect(screen.getByRole("link", { name: /球员101/ })).toHaveAttribute(
      "href",
      "/players/101",
    );
    expect(screen.getByRole("link", { name: /球员111/ })).toHaveAttribute(
      "href",
      "/players/111",
    );
    // 该赛事名单区球员（首发/替补分组行）
    expect(screen.getByRole("link", { name: /阿力/ })).toHaveAttribute(
      "href",
      "/players/1",
    );
    expect(screen.getByRole("link", { name: /赵盾/ })).toHaveAttribute(
      "href",
      "/players/2",
    );
  });
});

describe("014 lineup (AC-06)", () => {
  test("AC-06: 有该场首发时主客队各 11 人展示", async () => {
    const homeStarters = Array.from({ length: 11 }, (_, i) =>
      starterPlayer(101 + i, 1, "MF", i + 1),
    );
    const awayStarters = Array.from({ length: 11 }, (_, i) =>
      starterPlayer(201 + i, 2, "MF", i + 1),
    );
    mockDetailFlow([{}, {}], {
      starters: [...homeStarters, ...awayStarters],
    });
    const Page = (await import("@/app/matches/[id]/page")).default;
    render(await Page({ params: Promise.resolve({ id: "1" }) }));
    expect(screen.getAllByText("该场首发").length).toBe(2);
    expect(screen.getByText("球员105")).toBeInTheDocument();
    expect(screen.getByText("球员211")).toBeInTheDocument();
    expect(screen.queryByText("首发待定")).not.toBeInTheDocument();
  });

  test("AC-06: 未设定首发显示首发待定", async () => {
    mockDetailFlow([{}, {}]);
    const Page = (await import("@/app/matches/[id]/page")).default;
    render(await Page({ params: Promise.resolve({ id: "1" }) }));
    expect(screen.getAllByText("首发待定").length).toBe(2);
  });

  test("AC-06: lineup fetch 失败回退为首发待定", async () => {
    vi.mocked(apiGet)
      .mockResolvedValueOnce(matchData())
      .mockResolvedValueOnce({ data: redWolf })
      .mockResolvedValueOnce({ data: blueEagle })
      .mockResolvedValueOnce(formResponse(1))
      .mockResolvedValueOnce(formResponse(2))
      .mockRejectedValueOnce(new ApiError(500, "INTERNAL", "内部错误"));
    const Page = (await import("@/app/matches/[id]/page")).default;
    render(await Page({ params: Promise.resolve({ id: "1" }) }));
    expect(screen.getAllByText("首发待定").length).toBe(2);
    expect(screen.getAllByText("红狼").length).toBeGreaterThan(0);
  });
});
