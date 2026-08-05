import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { server } from "./server";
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

  test("renders tournament and group selects", async () => {
    server.use(
      http.get("*/api/tournaments", () =>
        HttpResponse.json({
          data: [
            {
              id: 1,
              name: "示例超级杯",
              year: "2026",
              country: "CN",
              createdAt: "",
            },
          ],
        }),
      ),
      http.get("*/api/tournaments/stages", () =>
        HttpResponse.json({ data: ["Group A"] }),
      ),
      http.get("*/api/standings", () => HttpResponse.json({ data: [] })),
    );
    render(<StandingsPage />);
    expect(await screen.findByLabelText("赛事")).toBeInTheDocument();
    expect(await screen.findByLabelText("小组 / 阶段")).toBeInTheDocument();
  });

  test("shows empty state when no data", async () => {
    server.use(
      http.get("*/api/tournaments", () => HttpResponse.json({ data: [] })),
      http.get("*/api/tournaments/stages", () =>
        HttpResponse.json({ data: [] }),
      ),
      http.get("*/api/standings", () => HttpResponse.json({ data: [] })),
    );
    render(<StandingsPage />);
    expect(await screen.findByText("暂无积分数据")).toBeInTheDocument();
  });
});
