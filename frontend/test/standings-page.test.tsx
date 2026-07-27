import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import StandingsPage from "@/app/standings/page";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("tournamentId=1&stage=Group+A"),
  useRouter: () => ({ push: vi.fn() }),
}));

describe("StandingsPage", () => {
  test("renders page heading", () => {
    render(<StandingsPage />);
    expect(screen.getByText("积分榜")).toBeInTheDocument();
  });

  test("renders filter bar with inputs", async () => {
    render(<StandingsPage />);
    expect(await screen.findByLabelText("赛事编号")).toBeInTheDocument();
    expect(await screen.findByLabelText("阶段 / 小组")).toBeInTheDocument();
  });

  test("shows table structure", async () => {
    render(<StandingsPage />);
    expect(screen.getByText("排名")).toBeInTheDocument();
    expect(screen.getByText("积分")).toBeInTheDocument();
  });
});
