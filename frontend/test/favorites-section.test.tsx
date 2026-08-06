import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  MemoryRouter,
  useSearchParams as useReactSearchParams,
  useNavigate,
} from "react-router-dom";
import { FavoritesSection } from "@/components/FavoritesSection";
import * as client from "@/lib/api.client";
import type { FavoriteItem, PagedFavorites } from "@/lib/types";

vi.mock("@/lib/api.client", () => ({
  apiDelete: vi.fn(),
}));
vi.mock("@/components/StatusBadge", () => ({
  StatusBadge: ({ status }: { status: string }) => <span>{status}</span>,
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
vi.mock("next/navigation", () => ({
  useSearchParams: () => useReactSearchParams()[0],
  useRouter: () => {
    const navigate = useNavigate();
    return { push: (url: string) => navigate(url) };
  },
}));

const mockedApiDelete = vi.mocked(client.apiDelete);

function wrap(children: React.ReactNode, initialPath = "/me") {
  return <MemoryRouter initialEntries={[initialPath]}>{children}</MemoryRouter>;
}

function favMatch(id: number): FavoriteItem {
  return {
    id,
    userId: 1,
    targetType: "match",
    targetId: id,
    createdAt: "2026-08-01T00:00:00.000Z",
    match: {
      id,
      tournamentId: 1,
      homeTeamId: 1,
      awayTeamId: 2,
      kickoffAt: "2026-07-10T12:00:00.000Z",
      status: "finished",
      homeScore: 2,
      awayScore: 1,
      stage: null,
      penaltyWinnerTeamId: null,
      penaltyHomeScore: null,
      penaltyAwayScore: null,
      round: null,
      createdAt: "2026-07-01T00:00:00.000Z",
    },
  };
}

function favTeam(id: number): FavoriteItem {
  return {
    id,
    userId: 1,
    targetType: "team",
    targetId: id,
    createdAt: "2026-08-01T00:00:00.000Z",
    team: {
      id,
      name: "巴西",
      shortName: "BRA",
      logoUrl: null,
      createdAt: "2026-07-01T00:00:00.000Z",
    },
  };
}

function pageResponse(
  items: FavoriteItem[],
  page: number,
  total: number,
): PagedFavorites {
  return { data: items, pagination: { page, pageSize: 10, total } };
}

function mockList(
  impl: (url: string) => Promise<PagedFavorites> | PagedFavorites,
) {
  vi.spyOn(globalThis, "fetch").mockImplementation(
    (input: RequestInfo | URL) => {
      const url = String(input);
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => impl(url),
      } as unknown as Response);
    },
  );
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("AC-F3: Tab 切换", () => {
  test("默认比赛 Tab，切换球队重置第 1 页并重新请求", async () => {
    const calls: string[] = [];
    mockList((url: string) => {
      calls.push(url);
      if (url.includes("type=team")) {
        return pageResponse([favTeam(3)], 1, 1);
      }
      return pageResponse([favMatch(1)], 1, 1);
    });
    render(wrap(<FavoritesSection />));
    expect(await screen.findByText("2 : 1")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: "球队" }));
    expect(await screen.findByText("巴西")).toBeInTheDocument();
    expect(calls.some((c) => c.includes("type=team&page=1"))).toBe(true);
  });
});

describe("AC-F4: 分页与翻页回退", () => {
  test("点第 2 页 → 重新请求 page=2", async () => {
    const calls: string[] = [];
    mockList((url: string) => {
      calls.push(url);
      if (url.includes("page=2")) {
        return pageResponse([favMatch(7)], 2, 15);
      }
      return pageResponse([favMatch(1)], 1, 15);
    });
    render(wrap(<FavoritesSection />));
    expect(await screen.findByText("2 : 1")).toBeInTheDocument();
    const page2 = await screen.findByRole("button", { name: "第 2 页" });
    await userEvent.click(page2);
    await waitFor(() =>
      expect(calls.some((c) => c.includes("page=2"))).toBe(true),
    );
    expect(await screen.findByText("2 : 1")).toBeInTheDocument();
  });

  test("page=2 且响应空 → 回退第 1 页重拉", async () => {
    const calls: string[] = [];
    mockList((url: string) => {
      calls.push(url);
      if (url.includes("page=2")) {
        return pageResponse([], 2, 0);
      }
      return pageResponse([favMatch(1)], 1, 0);
    });
    render(wrap(<FavoritesSection />, "/me?page=2"));
    await waitFor(() =>
      expect(calls.some((c) => c.includes("page=1"))).toBe(true),
    );
    expect(await screen.findByText("2 : 1")).toBeInTheDocument();
  });

  test("取消唯一一条后重新请求", async () => {
    const calls: string[] = [];
    mockList((url: string) => {
      calls.push(url);
      return pageResponse([favMatch(1)], 1, 1);
    });
    mockedApiDelete.mockResolvedValue(undefined);
    render(wrap(<FavoritesSection />));
    expect(await screen.findByText("2 : 1")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "取消" }));
    await waitFor(() =>
      expect(mockedApiDelete).toHaveBeenCalledWith("/api/me/favorites/match/1"),
    );
    expect(calls.length).toBeGreaterThanOrEqual(2);
  });
});

describe("AC-F5: 四态", () => {
  test("空结果显示暂无收藏", async () => {
    mockList(() => pageResponse([], 1, 0));
    render(wrap(<FavoritesSection />));
    expect(await screen.findByText("暂无收藏")).toBeInTheDocument();
  });

  test("错误显示重试按钮，点击后重拉", async () => {
    let failFirst = true;
    mockList(() => {
      if (failFirst) {
        failFirst = false;
        throw new Error("network");
      }
      return pageResponse([favMatch(1)], 1, 1);
    });
    render(wrap(<FavoritesSection />));
    const retry = await screen.findByRole("button", { name: "重试" });
    await userEvent.click(retry);
    expect(await screen.findByText("2 : 1")).toBeInTheDocument();
  });

  test("取消失败显示错误提示", async () => {
    mockList(() => pageResponse([favMatch(1)], 1, 1));
    mockedApiDelete.mockRejectedValue(new Error("network"));
    render(wrap(<FavoritesSection />));
    await userEvent.click(await screen.findByRole("button", { name: "取消" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });
});
