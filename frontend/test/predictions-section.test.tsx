import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  MemoryRouter,
  useSearchParams as useReactSearchParams,
  useNavigate,
} from "react-router-dom";
import { PredictionsSection } from "@/components/PredictionsSection";
import type { PredictionItem } from "@/lib/types";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
  }: {
    href: string;
    children: React.ReactNode;
  }) => <a href={href}>{children}</a>,
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => useReactSearchParams()[0],
  useRouter: () => {
    const navigate = useNavigate();
    return { push: (url: string) => navigate(url) };
  },
}));

function wrap(children: React.ReactNode, initialPath = "/me") {
  return <MemoryRouter initialEntries={[initialPath]}>{children}</MemoryRouter>;
}

function mockList(impl: (url: string) => unknown) {
  vi.spyOn(globalThis, "fetch").mockImplementation(
    (input: RequestInfo | URL) => {
      const url = String(input);
      try {
        const result = impl(url);
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => result,
        } as unknown as Response);
      } catch (e) {
        return Promise.reject(e);
      }
    },
  );
}

function item(
  id: number,
  result: PredictionItem["result"],
  matchStatus: string,
  actualHome: number | null,
  actualAway: number | null,
): PredictionItem {
  return {
    id,
    userId: 1,
    matchId: id,
    homeScore: 2,
    awayScore: 1,
    createdAt: "",
    updatedAt: "",
    match: {
      id,
      tournamentId: 1,
      homeTeamId: 1,
      awayTeamId: 2,
      kickoffAt: "2026-08-05T13:00:00Z",
      status: matchStatus as PredictionItem["match"]["status"],
      homeScore: actualHome,
      awayScore: actualAway,
      stage: null,
      penaltyWinnerTeamId: null,
      penaltyHomeScore: null,
      penaltyAwayScore: null,
      round: null,
      createdAt: "",
    },
    homeTeam: {
      id: 1,
      name: "红狼",
      shortName: "RED",
      logoUrl: null,
      createdAt: "",
    },
    awayTeam: {
      id: 2,
      name: "蓝鹰",
      shortName: "BLU",
      logoUrl: null,
      createdAt: "",
    },
    result,
  };
}

function pageResp(items: PredictionItem[], total: number) {
  return { data: items, pagination: { page: 1, pageSize: 10, total } };
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("PredictionsSection", () => {
  test("renders list with prediction scores and result badge", async () => {
    mockList(() => pageResp([item(1, "hit", "finished", 2, 1)], 1));
    render(wrap(<PredictionsSection />));
    expect(await screen.findByText(/红狼/)).toBeInTheDocument();
    expect(screen.getAllByText("命中").length).toBeGreaterThan(0);
    expect(screen.getByText(/蓝鹰/)).toBeInTheDocument();
  });

  test("result tab drives ?result= URL param", async () => {
    const calls: string[] = [];
    mockList((url: string) => {
      calls.push(url);
      return pageResp([item(1, "hit", "finished", 2, 1)], 1);
    });
    render(wrap(<PredictionsSection />));
    await screen.findByText(/红狼/);
    await userEvent.click(screen.getByRole("tab", { name: "命中" }));
    await waitFor(() =>
      expect(calls.some((c) => c.includes("result=hit"))).toBe(true),
    );
  });

  test("pending tab shows 未开始/进行中 sub-badges", async () => {
    mockList((url: string) => {
      if (url.includes("result=pending")) {
        return pageResp(
          [
            item(2, "pending", "scheduled", null, null),
            item(3, "pending", "in_progress", 1, 0),
          ],
          2,
        );
      }
      return pageResp([], 0);
    });
    render(wrap(<PredictionsSection />, "/me?result=pending"));
    expect(await screen.findByText("未开始")).toBeInTheDocument();
    expect(screen.getByText("进行中")).toBeInTheDocument();
  });

  test("empty shows 暂无预测", async () => {
    mockList(() => pageResp([], 0));
    render(wrap(<PredictionsSection />));
    expect(await screen.findByText("暂无预测")).toBeInTheDocument();
  });

  test("error shows retry", async () => {
    let fail = true;
    mockList(() => {
      if (fail) {
        fail = false;
        throw new Error("network");
      }
      return pageResp([item(1, "hit", "finished", 2, 1)], 1);
    });
    render(wrap(<PredictionsSection />));
    const retry = await screen.findByRole("button", { name: "重试" });
    await userEvent.click(retry);
    expect(await screen.findByText(/红狼/)).toBeInTheDocument();
  });
});
