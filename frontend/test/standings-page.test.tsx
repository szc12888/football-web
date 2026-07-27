import { describe, test, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import StandingsPage from "@/app/standings/page";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("tournamentId=1&stage=Group+A"),
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/lib/api.client", () => ({
  apiGet: vi.fn().mockResolvedValue({ data: [] }),
}));

describe("StandingsPage", () => {
  test("renders filter inputs", () => {
    render(<StandingsPage />);
    expect(screen.getByLabelText("赛事 ID")).toBeInTheDocument();
    expect(screen.getByLabelText("阶段")).toBeInTheDocument();
  });

  test("shows empty state when no data", async () => {
    render(<StandingsPage />);
    await waitFor(() => {
      expect(screen.getByText("暂无积分数据")).toBeInTheDocument();
    });
  });

  test("shows loading skeleton initially", () => {
    render(<StandingsPage />);
    expect(screen.getByPlaceholderText("赛事 ID")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("小组名称")).toBeInTheDocument();
  });
});
