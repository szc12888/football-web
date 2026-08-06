import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { server } from "./server";
import BracketPage from "@/app/bracket/page";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("tournamentId=2"),
  useRouter: () => ({ push: vi.fn() }),
}));

const GER_ID = 5;
const PAR_ID = 17;

const penaltyData = {
  data: [
    {
      label: "Semifinals",
      matches: [
        {
          id: 11,
          tournamentId: 2,
          homeTeamId: GER_ID,
          awayTeamId: PAR_ID,
          homeTeamName: "德国",
          awayTeamName: "巴拉圭",
          homeScore: 1,
          awayScore: 1,
          penaltyWinnerTeamId: PAR_ID,
          penaltyHomeScore: 3,
          penaltyAwayScore: 4,
          status: "finished",
          round: "Semi-final 1",
          stage: "Semifinals",
          kickoffAt: "2026-07-14T18:00:00Z",
        },
      ],
    },
  ],
};

const normalData = {
  data: [
    {
      label: "Semifinals",
      matches: [
        {
          id: 12,
          tournamentId: 2,
          homeTeamId: 1,
          awayTeamId: 2,
          homeTeamName: "红狼",
          awayTeamName: "蓝鹰",
          homeScore: 2,
          awayScore: 1,
          penaltyWinnerTeamId: null,
          penaltyHomeScore: null,
          penaltyAwayScore: null,
          status: "finished",
          round: "Semi-final 2",
          stage: "Semifinals",
          kickoffAt: "2026-07-14T20:00:00Z",
        },
      ],
    },
  ],
};

describe("BracketPage penalty shootout", () => {
  test("AC-04: penalty winner highlighted with badge and penalty score", async () => {
    server.use(http.get("*/api/bracket", () => HttpResponse.json(penaltyData)));
    render(<BracketPage />);
    expect(await screen.findByText("德国")).toBeInTheDocument();
    expect(screen.getByText("巴拉圭")).toBeInTheDocument();
    expect(screen.getByText("（点球 3-4）")).toBeInTheDocument();
    expect(screen.getByText("点球晋级")).toBeInTheDocument();
  });

  test("AC-04: penalty winner row carries winner highlight class, loser does not", async () => {
    server.use(http.get("*/api/bracket", () => HttpResponse.json(penaltyData)));
    render(<BracketPage />);
    await screen.findByText("德国");
    const parRow = screen.getByText("巴拉圭").closest(".win");
    expect(parRow).not.toBeNull();
    const gerRow = screen.getByText("德国").closest(".win");
    expect(gerRow).toBeNull();
  });

  test("AC-04: non-penalty match shows no 点球晋级 badge or penalty score", async () => {
    server.use(http.get("*/api/bracket", () => HttpResponse.json(normalData)));
    render(<BracketPage />);
    await screen.findByText("红狼");
    expect(screen.queryByText("点球晋级")).not.toBeInTheDocument();
    expect(screen.queryByText(/（点球/)).not.toBeInTheDocument();
  });
});
