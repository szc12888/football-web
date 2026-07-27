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
    server.use(
      http.get("*/api/bracket", () => {
        return new Promise(() => {});
      }),
    );
    render(<BracketPage />);
    expect(document.querySelector(".animate-pulse")).toBeInTheDocument();
  });

  test("renders page heading and bracket structure when data loads", async () => {
    server.use(
      http.get("*/api/bracket", () => HttpResponse.json(mockBracketData)),
    );
    render(<BracketPage />);
    expect(await screen.findByText("淘汰赛对阵图")).toBeInTheDocument();
    expect(screen.getByText("Semifinals")).toBeInTheDocument();
    expect(screen.getByText("决赛")).toBeInTheDocument();
    expect(screen.getByText("三四名决赛")).toBeInTheDocument();
  });

  test("renders team names in all matches", async () => {
    server.use(
      http.get("*/api/bracket", () => HttpResponse.json(mockBracketData)),
    );
    render(<BracketPage />);
    await screen.findByText("淘汰赛对阵图");
    expect(screen.getAllByText("红狼")).toHaveLength(2);
    expect(screen.getAllByText("蓝鹰")).toHaveLength(2);
    expect(screen.getAllByText("铁骑")).toHaveLength(2);
    expect(screen.getAllByText("雷暴")).toHaveLength(2);
  });

  test("renders status badges", async () => {
    server.use(
      http.get("*/api/bracket", () => HttpResponse.json(mockBracketData)),
    );
    render(<BracketPage />);
    const finished = await screen.findAllByText("已结束");
    const scheduled = screen.getAllByText("未开始");
    expect(finished).toHaveLength(2);
    expect(scheduled).toHaveLength(2);
  });

  test("shows empty state when no rounds data", async () => {
    server.use(
      http.get("*/api/bracket", () => HttpResponse.json({ data: [] })),
    );
    render(<BracketPage />);
    expect(await screen.findByText("暂无对阵数据")).toBeInTheDocument();
  });

  test("shows error state on fetch failure", async () => {
    server.use(
      http.get("*/api/bracket", () => HttpResponse.json(null, { status: 500 })),
    );
    render(<BracketPage />);
    expect(await screen.findByText("加载对阵图失败")).toBeInTheDocument();
  });
});
