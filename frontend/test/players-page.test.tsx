import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  MemoryRouter,
  useSearchParams as useReactSearchParams,
  useNavigate,
} from "react-router-dom";
import PlayersPage from "@/app/players/page";
import type { PlayerSearchItem } from "@/lib/types";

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

function wrap(children: React.ReactNode, initialPath = "/players") {
  return <MemoryRouter initialEntries={[initialPath]}>{children}</MemoryRouter>;
}

function summary(
  tournamentId: number,
  teamId: number,
  overrides: Partial<PlayerSearchItem["summary"][number]> = {},
) {
  return {
    tournamentId,
    tournamentName: `赛事${tournamentId}`,
    teamId,
    teamName: `队伍${teamId}`,
    number: 10,
    position: "FW",
    isStarter: true,
    ...overrides,
  } as PlayerSearchItem["summary"][number];
}

function makePlayers(n: number): PlayerSearchItem[] {
  return Array.from({ length: n }, (_, i) => ({
    id: i + 1,
    name: `球员${i + 1}`,
    photoUrl: i % 2 === 0 ? `/photos/p${i + 1}.jpg` : null,
    summary: [summary(1, 1)],
  }));
}

function pageResponse(items: PlayerSearchItem[], page: number, total: number) {
  return {
    data: items,
    pagination: { page, pageSize: 12, total },
  };
}

function mockList(impl: (url: string) => unknown) {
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

describe("PlayersPage", () => {
  test("AC-03: 渲染球员卡片网格 + 总数", async () => {
    mockList(() => pageResponse(makePlayers(12), 1, 52));
    render(wrap(<PlayersPage />));
    expect(await screen.findByText("共 52 名球员")).toBeInTheDocument();
    expect(await screen.findByText("球员1")).toBeInTheDocument();
    expect(screen.getByText("球员12")).toBeInTheDocument();
  });

  test("AC-03: 卡片链接到 /players/{id}", async () => {
    mockList(() => pageResponse(makePlayers(12), 1, 52));
    render(wrap(<PlayersPage />));
    const cards = await screen.findAllByRole("link", { name: /^球员1/ });
    const first = cards[0];
    expect(first).toHaveAttribute("href", "/players/1");
  });

  test("AC-03: 有照片球员渲染 img，无照片渲染首字母", async () => {
    mockList(() =>
      pageResponse(
        [
          {
            id: 1,
            name: "梅西",
            photoUrl: "/photos/messi.jpg",
            summary: [summary(2, 5)],
          },
          {
            id: 2,
            name: "阿力",
            photoUrl: null,
            summary: [summary(1, 1)],
          },
        ],
        1,
        2,
      ),
    );
    render(wrap(<PlayersPage />));
    expect(await screen.findByText("梅西")).toBeInTheDocument();
    const imgs = document.querySelectorAll("img");
    expect(imgs.length).toBe(1);
    expect(imgs[0]).toHaveAttribute("src", "/photos/messi.jpg");
    expect(screen.getByText("阿")).toBeInTheDocument();
  });

  test("AC-03: 照片加载失败回退首字母", async () => {
    mockList(() =>
      pageResponse(
        [{ id: 1, name: "梅西", photoUrl: "/bad.jpg", summary: [] }],
        1,
        1,
      ),
    );
    render(wrap(<PlayersPage />));
    expect(await screen.findByText("梅西")).toBeInTheDocument();
    const img = document.querySelector("img") as HTMLImageElement;
    expect(img).toBeInTheDocument();
    fireEvent.error(img);
    expect(screen.getByText("梅")).toBeInTheDocument();
  });

  test("AC-03: 履历摘要展示前 2 条 + 等 N 条 + 暂无参赛记录", async () => {
    mockList(() =>
      pageResponse(
        [
          {
            id: 1,
            name: "梅西",
            photoUrl: null,
            summary: [
              summary(2, 5),
              summary(3, 6),
              summary(4, 7),
              summary(5, 8),
            ],
          },
          {
            id: 2,
            name: "新秀",
            photoUrl: null,
            summary: [],
          },
        ],
        1,
        2,
      ),
    );
    render(wrap(<PlayersPage />));
    expect(await screen.findByText("梅西")).toBeInTheDocument();
    expect(screen.getByText("赛事2/队伍5 #10 FW")).toBeInTheDocument();
    expect(screen.getByText("赛事3/队伍6 #10 FW")).toBeInTheDocument();
    expect(screen.queryByText("赛事4/队伍7 #10 FW")).not.toBeInTheDocument();
    expect(screen.getByText("等 2 条")).toBeInTheDocument();
    expect(screen.getByText("暂无参赛记录")).toBeInTheDocument();
  });

  test("AC-03: 搜索防抖 300ms 后带 q 参数请求", async () => {
    const calls: string[] = [];
    mockList((url: string) => {
      calls.push(url);
      const kw = new URL(url, "http://x").searchParams.get("q") ?? "";
      const all = makePlayers(52);
      const hit = kw ? all.filter((p) => p.name.includes(kw)) : all;
      return pageResponse(hit.slice(0, 12), 1, hit.length);
    });
    render(wrap(<PlayersPage />));
    await screen.findByText("球员1");
    await userEvent.type(screen.getByPlaceholderText(/搜索/), "球员3");
    await waitFor(() =>
      expect(calls.some((c) => c.includes("q=%E7%90%83%E5%91%983"))).toBe(true),
    );
    expect(await screen.findByText("找到 11 名球员")).toBeInTheDocument();
  });

  test("AC-03: 分页按钮切换页码", async () => {
    const calls: string[] = [];
    mockList((url: string) => {
      calls.push(url);
      const p = Number(
        new URL(url, "http://x").searchParams.get("page") ?? "1",
      );
      return pageResponse(makePlayers(12), p, 52);
    });
    render(wrap(<PlayersPage />));
    await screen.findByText("球员1");
    // 52 人 / 12 = 5 页（≤5 全显），窗口不收缩
    expect(screen.getByRole("button", { name: "第 5 页" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "第 6 页" })).toBeNull();
    await userEvent.click(
      await screen.findByRole("button", { name: "第 2 页" }),
    );
    await waitFor(() =>
      expect(calls.some((c) => c.includes("page=2"))).toBe(true),
    );
  });

  test("AC-03: 空结果显示暂无球员", async () => {
    mockList(() => pageResponse([], 1, 0));
    render(wrap(<PlayersPage />));
    expect(await screen.findByText("暂无球员")).toBeInTheDocument();
  });

  test("AC-03: 错误显示重试，点击后恢复", async () => {
    let failFirst = true;
    mockList(() => {
      if (failFirst) {
        failFirst = false;
        throw new Error("network");
      }
      return pageResponse(makePlayers(12), 1, 52);
    });
    render(wrap(<PlayersPage />));
    const retry = await screen.findByRole("button", { name: "重试" });
    await userEvent.click(retry);
    expect(await screen.findByText("球员1")).toBeInTheDocument();
  });
});
