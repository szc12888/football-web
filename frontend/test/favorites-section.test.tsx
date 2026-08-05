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
  apiGet: vi.fn(),
  apiDelete: vi.fn(),
}));
vi.mock("@/components/StatusBadge", () => ({
  StatusBadge: ({ status }: { status: string }) => <span>{status}</span>,
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => useReactSearchParams()[0],
  useRouter: () => {
    const navigate = useNavigate();
    return { push: (url: string) => navigate(url) };
  },
}));

const mockedApiGet = vi.mocked(client.apiGet);
const mockedApiDelete = vi.mocked(client.apiDelete);

function wrap(children: React.ReactNode) {
  return <MemoryRouter>{children}</MemoryRouter>;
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

function pageResponse(items: FavoriteItem[], page: number, total: number): PagedFavorites {
  return { data: items, pagination: { page, pageSize: 10, total } };
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("AC-F3: Tab 切换", () => {
  test("默认比赛 Tab，切换球队重置第 1 页并重新请求", async () => {
    const calls: string[] = [];
    mockedApiGet.mockImplementation((path: string) => {
      calls.push(path);
      if (path.includes("type=team")) {
        return Promise.resolve(pageResponse([favTeam(3)], 1, 1));
      }
      return Promise.resolve(pageResponse([favMatch(1)], 1, 1));
    });
    render(wrap(<FavoritesSection />));
    expect(await screen.findByText("2 : 1")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: "球队" }));
    expect(await screen.findByText("巴西")).toBeInTheDocument();
    expect(calls.some((c) => c.includes("type=team&page=1"))).toBe(true);
  });
});

describe("AC-F4: 翻页回退", () => {
  test("initialPage=2 且响应空 → 回退第 1 页重拉", async () => {
    const calls: string[] = [];
    mockedApiGet.mockImplementation((path: string) => {
      calls.push(path);
      if (path.includes("page=2")) {
        return Promise.resolve(pageResponse([], 2, 0));
      }
      return Promise.resolve(pageResponse([favMatch(1)], 1, 1));
    });
    render(wrap(<FavoritesSection />));
    await waitFor(() => expect(calls.some((c) => c.includes("page=1"))).toBe(true));
    expect(await screen.findByText("2 : 1")).toBeInTheDocument();
  });

  test("取消唯一一条后触发重拉", async () => {
    mockedApiGet.mockImplementation((path: string) => {
      if (path.includes("page=1")) {
        return Promise.resolve(pageResponse([favMatch(1)], 1, 1));
      }
      return Promise.resolve(pageResponse([], 2, 0));
    });
    mockedApiDelete.mockResolvedValue(undefined);
    render(wrap(<FavoritesSection />));
    await userEvent.click(await screen.findByRole("button", { name: "取消" }));
    await waitFor(() => expect(mockedApiDelete).toHaveBeenCalledWith("/api/me/favorites/match/1"));
  });
});

describe("AC-F5: 四态", () => {
  test("空结果显示暂无收藏", async () => {
    mockedApiGet.mockResolvedValue(pageResponse([], 1, 0));
    render(wrap(<FavoritesSection />));
    expect(await screen.findByText("暂无收藏")).toBeInTheDocument();
  });

  test("错误显示重试按钮，点击后重拉", async () => {
    mockedApiGet
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce(pageResponse([favMatch(1)], 1, 1));
    render(wrap(<FavoritesSection />));
    const retry = await screen.findByRole("button", { name: "重试" });
    await userEvent.click(retry);
    expect(await screen.findByText("2 : 1")).toBeInTheDocument();
  });

  test("加载态显示骨架", async () => {
    let resolveList: (v: PagedFavorites) => void;
    mockedApiGet.mockReturnValue(
      new Promise((resolve) => {
        resolveList = resolve;
      }),
    );
    render(wrap(<FavoritesSection />));
    expect(document.querySelector(".animate-pulse")).not.toBeNull();
    resolveList!(pageResponse([favMatch(1)], 1, 1));
  });
});
