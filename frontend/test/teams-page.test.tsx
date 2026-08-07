import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  MemoryRouter,
  useSearchParams as useReactSearchParams,
  useNavigate,
} from "react-router-dom";
import TeamsPage from "@/app/teams/page";
import type { Team } from "@/lib/types";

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

function wrap(children: React.ReactNode, initialPath = "/teams") {
  return <MemoryRouter initialEntries={[initialPath]}>{children}</MemoryRouter>;
}

function makeTeams(n: number): Team[] {
  return Array.from({ length: n }, (_, i) => ({
    id: i + 1,
    name: `球队${i + 1}`,
    shortName: `T${i + 1}`,
    logoUrl: null,
    createdAt: "2026-01-01T00:00:00.000Z",
  }));
}

function pageResponse(items: Team[], page: number, total: number) {
  return {
    data: items,
    pagination: { page, pageSize: 12, total },
  };
}

function mockList(impl: (url: string) => unknown) {
  vi.spyOn(globalThis, "fetch").mockImplementation(
    (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/tournaments") && !url.includes("/teams")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            data: [
              {
                id: 1,
                name: "示例超级杯",
                year: "2026",
                country: "CN",
                createdAt: "",
              },
              {
                id: 2,
                name: "2026 世界杯",
                year: "2026",
                country: "US",
                createdAt: "",
              },
            ],
          }),
        } as unknown as Response);
      }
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

describe("TeamsPage", () => {
  test("渲染球队卡片网格 + 总数", async () => {
    mockList((url: string) => {
      if (url.includes("pageSize=12")) {
        return pageResponse(makeTeams(12), 1, 52);
      }
      return pageResponse([], 1, 0);
    });
    render(wrap(<TeamsPage />));
    expect(await screen.findByText("共 52 支球队")).toBeInTheDocument();
    expect(await screen.findByText("球队1")).toBeInTheDocument();
    expect(screen.getByText("T1")).toBeInTheDocument();
  });

  test("卡片链接到 /teams/{id}", async () => {
    mockList((url: string) => pageResponse(makeTeams(12), 1, 52));
    render(wrap(<TeamsPage />));
    const cards = await screen.findAllByRole("link", { name: /^球队1/ });
    const first = cards[0];
    expect(first).toHaveAttribute("href", "/teams/1");
  });

  test("搜索过滤球队", async () => {
    const calls: string[] = [];
    mockList((url: string) => {
      calls.push(url);
      const kw = new URL(url, "http://x").searchParams.get("q") ?? "";
      const all = makeTeams(52);
      const hit = kw
        ? all.filter((t) => t.name.includes(kw) || t.shortName.includes(kw))
        : all;
      return pageResponse(hit.slice(0, 12), 1, hit.length);
    });
    render(wrap(<TeamsPage />));
    await screen.findByText("球队1");
    await userEvent.type(screen.getByPlaceholderText(/搜索/), "球队3");
    await waitFor(() =>
      expect(calls.some((c) => c.includes("q=%E7%90%83%E9%98%9F3"))).toBe(true),
    );
  });

  test("空结果显示暂无球队", async () => {
    mockList(() => pageResponse([], 1, 0));
    render(wrap(<TeamsPage />));
    expect(await screen.findByText("暂无球队")).toBeInTheDocument();
  });

  test("错误显示重试，点击后恢复", async () => {
    let failFirst = true;
    mockList(() => {
      if (failFirst) {
        failFirst = false;
        throw new Error("network");
      }
      return pageResponse(makeTeams(12), 1, 52);
    });
    render(wrap(<TeamsPage />));
    const retry = await screen.findByRole("button", { name: "重试" });
    await userEvent.click(retry);
    expect(await screen.findByText("球队1")).toBeInTheDocument();
  });

  test("分页按钮切换页码", async () => {
    const calls: string[] = [];
    mockList((url: string) => {
      calls.push(url);
      const p = Number(
        new URL(url, "http://x").searchParams.get("page") ?? "1",
      );
      return pageResponse(makeTeams(12), p, 52);
    });
    render(wrap(<TeamsPage />));
    await screen.findByText("球队1");
    // 52 队 / 12 = 5 页（≤5 全显），窗口不收缩
    expect(screen.getByRole("button", { name: "第 5 页" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "第 6 页" })).toBeNull();
    await userEvent.click(
      await screen.findByRole("button", { name: "第 2 页" }),
    );
    await waitFor(() =>
      expect(calls.some((c) => c.includes("page=2"))).toBe(true),
    );
  });

  test("赛事下拉筛选调用 /api/tournaments/{id}/teams", async () => {
    const calls: string[] = [];
    mockList((url: string) => {
      calls.push(url);
      if (url.includes("/api/tournaments/1/teams")) {
        return pageResponse(
          [
            {
              id: 1,
              name: "红狼",
              shortName: "RED",
              logoUrl: null,
              createdAt: "",
            },
          ],
          1,
          1,
        );
      }
      return pageResponse(makeTeams(12), 1, 52);
    });
    render(wrap(<TeamsPage />));
    await screen.findByText("球队1");
    await userEvent.selectOptions(screen.getByLabelText("选择赛事"), "1");
    await waitFor(() =>
      expect(calls.some((c) => c.includes("/api/tournaments/1/teams"))).toBe(
        true,
      ),
    );
    expect(await screen.findByText("红狼")).toBeInTheDocument();
  });

  test("赛事筛选 URL 参数同步", async () => {
    mockList((url: string) => {
      if (url.includes("/api/tournaments/1/teams")) {
        return pageResponse(
          [
            {
              id: 1,
              name: "红狼",
              shortName: "RED",
              logoUrl: null,
              createdAt: "",
            },
          ],
          1,
          1,
        );
      }
      return pageResponse(makeTeams(12), 1, 52);
    });
    render(wrap(<TeamsPage />, "/teams?tournamentId=1"));
    expect(await screen.findByText("红狼")).toBeInTheDocument();
    expect(screen.getByLabelText("选择赛事")).toHaveValue("1");
  });

  test("赛事切换清除 page 参数", async () => {
    const calls: string[] = [];
    mockList((url: string) => {
      calls.push(url);
      if (url.includes("/api/tournaments/1/teams")) {
        return pageResponse(
          [
            {
              id: 1,
              name: "红狼",
              shortName: "RED",
              logoUrl: null,
              createdAt: "",
            },
          ],
          1,
          1,
        );
      }
      return pageResponse(makeTeams(12), 1, 52);
    });
    render(wrap(<TeamsPage />, "/teams?page=3"));
    await screen.findByText("球队1");
    await userEvent.selectOptions(screen.getByLabelText("选择赛事"), "1");
    await waitFor(() =>
      expect(
        calls.some(
          (c) => c.includes("/api/tournaments/1/teams") && c.includes("page=1"),
        ),
      ).toBe(true),
    );
  });
});
