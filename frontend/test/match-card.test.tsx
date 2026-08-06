import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MatchCard } from "@/components/MatchCard";
import type { Match, Team } from "@/lib/types";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
  }: {
    href: string;
    children: React.ReactNode;
  }) => <a href={href}>{children}</a>,
}));

const home: Team = {
  id: 1,
  name: "红狼",
  shortName: "RED",
  logoUrl: null,
  createdAt: "2026-07-01T00:00:00.000Z",
};
const away: Team = {
  id: 2,
  name: "蓝鹰",
  shortName: "BLU",
  logoUrl: null,
  createdAt: "2026-07-01T00:00:00.000Z",
};

describe("MatchCard", () => {
  test("finished match shows score", () => {
    const m: Match = {
      id: 1,
      tournamentId: 1,
      homeTeamId: 1,
      awayTeamId: 2,
      kickoffAt: "2026-08-01T10:00:00Z",
      status: "finished",
      penaltyWinnerTeamId: null,
      penaltyHomeScore: null,
      penaltyAwayScore: null,
      homeScore: 2,
      awayScore: 1,
      stage: "Group A",
      round: "1",
      createdAt: "2026-07-01T00:00:00.000Z",
    };
    render(<MatchCard match={m} homeTeam={home} awayTeam={away} />);
    expect(screen.getByText("红狼")).toBeInTheDocument();
    expect(screen.getByText("蓝鹰")).toBeInTheDocument();
    expect(screen.getByText("已结束")).toBeInTheDocument();
    expect(screen.getByLabelText("2 比 1")).toBeInTheDocument();
  });

  test("scheduled match hides score", () => {
    const m: Match = {
      id: 4,
      tournamentId: 1,
      homeTeamId: 2,
      awayTeamId: 4,
      kickoffAt: "2026-08-05T13:00:00Z",
      status: "scheduled",
      penaltyWinnerTeamId: null,
      penaltyHomeScore: null,
      penaltyAwayScore: null,
      homeScore: null,
      awayScore: null,
      stage: "Group A",
      round: "2",
      createdAt: "2026-07-01T00:00:00.000Z",
    };
    render(<MatchCard match={m} homeTeam={home} awayTeam={away} />);
    expect(screen.getByText("未开始")).toBeInTheDocument();
    // 无比分 aria-label（"比赛 4" ID 标签不在此匹配范围）
    expect(screen.queryByLabelText(/^\d+ 比 \d+$/)).not.toBeInTheDocument();
  });

  test("012 AC-04: card shows match id badge", () => {
    const m: Match = {
      id: 1,
      tournamentId: 1,
      homeTeamId: 1,
      awayTeamId: 2,
      kickoffAt: "2026-08-01T10:00:00Z",
      status: "finished",
      penaltyWinnerTeamId: null,
      penaltyHomeScore: null,
      penaltyAwayScore: null,
      homeScore: 2,
      awayScore: 1,
      stage: "Group A",
      round: "1",
      createdAt: "2026-07-01T00:00:00.000Z",
    };
    render(<MatchCard match={m} homeTeam={home} awayTeam={away} />);
    expect(screen.getByLabelText("比赛 1")).toBeInTheDocument();
    expect(screen.getByText("#1")).toBeInTheDocument();
  });

  test("card links to match detail page", () => {
    const m: Match = {
      id: 7,
      tournamentId: 1,
      homeTeamId: 1,
      awayTeamId: 2,
      kickoffAt: "2026-08-05T13:00:00Z",
      status: "scheduled",
      penaltyWinnerTeamId: null,
      penaltyHomeScore: null,
      penaltyAwayScore: null,
      homeScore: null,
      awayScore: null,
      stage: "Group A",
      round: "2",
      createdAt: "2026-07-01T00:00:00.000Z",
    };
    render(<MatchCard match={m} homeTeam={home} awayTeam={away} />);
    expect(screen.getByRole("link")).toHaveAttribute("href", "/matches/7");
  });
});
