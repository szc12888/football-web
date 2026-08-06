import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { server } from "./server";
import BracketPage from "@/app/bracket/page";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("tournamentId=1"),
  useRouter: () => ({ push: vi.fn() }),
}));

const mockBracketData = {
  data: [
    {
      label: "Semifinals",
      matches: [
        {
          id: 1,
          round: "Semi-final 1",
          homeTeamName: "红狼",
          awayTeamName: "蓝鹰",
          homeScore: 2,
          awayScore: 1,
          status: "finished",
          kickoffAt: "2026-08-01T10:00:00Z",
        },
        {
          id: 2,
          round: "Semi-final 2",
          homeTeamName: "铁骑",
          awayTeamName: "雷暴",
          homeScore: 0,
          awayScore: 1,
          status: "finished",
          kickoffAt: "2026-08-01T14:00:00Z",
        },
      ],
    },
    {
      label: "Final",
      matches: [
        {
          id: 3,
          round: "Final",
          homeTeamName: "红狼",
          awayTeamName: "雷暴",
          homeScore: null,
          awayScore: null,
          status: "scheduled",
          kickoffAt: "2026-08-05T18:00:00Z",
        },
      ],
    },
    {
      label: "Third Place",
      matches: [
        {
          id: 4,
          round: "Third Place",
          homeTeamName: "蓝鹰",
          awayTeamName: "铁骑",
          homeScore: null,
          awayScore: null,
          status: "scheduled",
          kickoffAt: "2026-08-04T18:00:00Z",
        },
      ],
    },
  ],
};

describe("BracketPage", () => {
  test("renders loading skeleton initially", () => {
    server.use(http.get("*/api/bracket", () => new Promise(() => {})));
    render(<BracketPage />);
    expect(document.querySelector(".animate-pulse")).toBeInTheDocument();
  });

  test("renders page heading and bracket structure when data loads", async () => {
    server.use(
      http.get("*/api/bracket", () => HttpResponse.json(mockBracketData)),
    );
    render(<BracketPage />);
    expect(await screen.findByText("淘汰赛对阵图")).toBeInTheDocument();
    expect(screen.getByText("半决赛")).toBeInTheDocument();
    expect(screen.getAllByText("决赛").length).toBeGreaterThan(0);
    expect(screen.getAllByText("三四名决赛").length).toBeGreaterThan(0);
  });

  test("renders team names in all matches", async () => {
    server.use(
      http.get("*/api/bracket", () => HttpResponse.json(mockBracketData)),
    );
    render(<BracketPage />);
    await screen.findByText("淘汰赛对阵图");
    expect(screen.getAllByText("红狼").length).toBeGreaterThan(0);
    expect(screen.getAllByText("蓝鹰").length).toBeGreaterThan(0);
    expect(screen.getAllByText("铁骑").length).toBeGreaterThan(0);
    expect(screen.getAllByText("雷暴").length).toBeGreaterThan(0);
  });

  test("renders status badges", async () => {
    server.use(
      http.get("*/api/bracket", () => HttpResponse.json(mockBracketData)),
    );
    render(<BracketPage />);
    expect((await screen.findAllByText("已结束")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("未开始").length).toBeGreaterThan(0);
  });

  test("match cards link to match detail pages", async () => {
    server.use(
      http.get("*/api/bracket", () => HttpResponse.json(mockBracketData)),
    );
    render(<BracketPage />);
    const link = await screen.findByRole("link", { name: "查看比赛 1 详情" });
    expect(link).toHaveAttribute("href", "/matches/1");
    expect(
      screen.getByRole("link", { name: "查看比赛 2 详情" }),
    ).toHaveAttribute("href", "/matches/2");
  });

  test("shows empty state when no rounds data", async () => {
    server.use(
      http.get("*/api/bracket", () => HttpResponse.json({ data: [] })),
    );
    render(<BracketPage />);
    expect(await screen.findByText("小组赛进行中")).toBeInTheDocument();
  });

  test("shows error state on fetch failure", async () => {
    server.use(
      http.get("*/api/bracket", () => HttpResponse.json(null, { status: 500 })),
    );
    render(<BracketPage />);
    expect(await screen.findByText("加载对阵图失败")).toBeInTheDocument();
  });
});
