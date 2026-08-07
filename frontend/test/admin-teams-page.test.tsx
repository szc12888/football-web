import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  MemoryRouter,
  useSearchParams as useReactSearchParams,
  useNavigate,
} from "react-router-dom";
import { ApiError } from "@/lib/api-error";
import type { Player, PlayerLinkRow, Team } from "@/lib/types";

vi.mock("@/lib/auth-context", () => ({ useUser: vi.fn() }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => useReactSearchParams()[0],
  useRouter: () => {
    const navigate = useNavigate();
    return { push: (url: string) => navigate(url) };
  },
}));
vi.mock("@/lib/api.client", () => ({
  apiPost: vi.fn(),
  apiPatch: vi.fn(),
  apiDelete: vi.fn(),
}));

import { useUser } from "@/lib/auth-context";
import { apiPost, apiPatch, apiDelete } from "@/lib/api.client";
import AdminTeamsPage from "@/app/admin/teams/page";

const mockedUseUser = vi.mocked(useUser);
const mockedApiPost = vi.mocked(apiPost);
const mockedApiPatch = vi.mocked(apiPatch);
const mockedApiDelete = vi.mocked(apiDelete);

const adminUser = {
  user: {
    id: 1,
    username: "admin",
    role: "admin" as const,
    nickname: "管理员",
    isActive: true,
    createdAt: "",
    updatedAt: "",
  },
  loading: false,
  refetch: vi.fn(),
};

const team = (id: number, name: string, shortName: string): Team => ({
  id,
  name,
  shortName,
  logoUrl: null,
  createdAt: "",
});

const player = (id: number, teamId: number, name: string): Player => ({
  id,
  tournamentId: 1,
  teamId,
  name,
  position: "MF",
  number: id % 100,
  isStarter: true,
  createdAt: "",
});

const linkRow = (
  playerId: number,
  teamId: number,
  name: string,
): PlayerLinkRow => ({
  playerId,
  tournamentId: 1,
  tournamentName: "示例超级杯",
  teamId,
  teamName: "红狼",
  name,
  number: playerId % 100,
  position: "MF",
  isStarter: true,
});

const teams = [team(1, "红狼", "RED"), team(2, "蓝鹰", "BLU")];
const teamPlayers = [linkRow(101, 1, "张三"), linkRow(102, 1, "李四")];

const tournaments = [
  { id: 1, name: "示例超级杯", year: "2026", country: "CN", createdAt: "" },
  { id: 2, name: "2026 世界杯", year: "2026", country: "US", createdAt: "" },
];

function mockFetchAdmin() {
  const spy = vi.spyOn(globalThis, "fetch");
  spy.mockImplementation((input: RequestInfo | URL) => {
    const url = String(input);
    if (url.startsWith("/api/teams?")) {
      const q = new URLSearchParams(url.split("?")[1]).get("q") ?? "";
      const data = q ? teams.filter((t) => t.name.includes(q)) : teams;
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({
          data,
          pagination: { page: 1, pageSize: 100, total: data.length },
        }),
      } as unknown as Response);
    }
    if (url.startsWith("/api/players?teamId=1")) {
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({ data: teamPlayers }),
      } as unknown as Response);
    }
    if (url.startsWith("/api/players?q=")) {
      const query = decodeURIComponent(url.split("q=")[1] ?? "");
      const matches =
        query === "张三"
          ? [
              {
                id: 101,
                name: "张三",
                summary: [
                  {
                    tournamentId: 1,
                    tournamentName: "示例超级杯",
                    teamId: 1,
                    teamName: "红狼",
                    number: 8,
                    position: "MF",
                    isStarter: true,
                  },
                  {
                    tournamentId: 2,
                    tournamentName: "2026 世界杯",
                    teamId: 1,
                    teamName: "红狼",
                    number: 10,
                    position: "FW",
                    isStarter: false,
                  },
                ],
              },
            ]
          : [];
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({ data: matches }),
      } as unknown as Response);
    }
    if (url.startsWith("/api/tournaments")) {
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({ data: tournaments }),
      } as unknown as Response);
    }
    return Promise.resolve({
      ok: false,
      status: 404,
      json: async () => ({}),
    } as unknown as Response);
  });
}

async function renderPage() {
  mockedUseUser.mockReturnValue(adminUser);
  mockFetchAdmin();
  render(
    <MemoryRouter initialEntries={["/admin/teams"]}>
      <AdminTeamsPage />
    </MemoryRouter>,
  );
  await screen.findByText("红狼");
}

async function openCreateTeamModal() {
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "新建球队" }));
  await user.type(screen.getByLabelText("队名"), "测试队");
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("admin/teams 球队 CRUD（015 AC-02..AC-05）", () => {
  test("创建球队成功：POST 后提示并刷新列表", async () => {
    mockedApiPost.mockResolvedValue({ data: team(99, "测试队", "TST") });
    const user = userEvent.setup();
    await renderPage();
    const fetchCallsBefore = vi.mocked(globalThis.fetch).mock.calls.length;

    await openCreateTeamModal();
    await user.click(screen.getByRole("button", { name: "创建球队" }));

    await waitFor(() => expect(mockedApiPost).toHaveBeenCalledTimes(1));
    expect(mockedApiPost).toHaveBeenCalledWith("/api/admin/teams", {
      name: "测试队",
    });
    expect(await screen.findByText("已创建球队「测试队」")).toBeInTheDocument();
    await waitFor(() =>
      expect(vi.mocked(globalThis.fetch).mock.calls.length).toBeGreaterThan(
        fetchCallsBefore,
      ),
    );
  });

  test("创建球队 409 TEAM_NAME_TAKEN 弹窗显示错误且不关闭", async () => {
    mockedApiPost.mockRejectedValue(
      new ApiError(409, "TEAM_NAME_TAKEN", "队名已被使用"),
    );
    const user = userEvent.setup();
    await renderPage();

    await openCreateTeamModal();
    await user.click(screen.getByRole("button", { name: "创建球队" }));

    expect(await screen.findByText("队名已被使用")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "创建球队" }),
    ).toBeInTheDocument();
  });

  test("编辑球队成功：PATCH 部分字段", async () => {
    mockedApiPatch.mockResolvedValue({ data: team(1, "红狼", "REDX") });
    const user = userEvent.setup();
    await renderPage();

    await user.click(screen.getByRole("button", { name: "编辑球队 红狼" }));
    const shortInput = screen.getByLabelText("简称");
    await user.clear(shortInput);
    await user.type(shortInput, "REDX");
    await user.click(screen.getByRole("button", { name: "保存修改" }));

    await waitFor(() => expect(mockedApiPatch).toHaveBeenCalledTimes(1));
    expect(mockedApiPatch).toHaveBeenCalledWith("/api/admin/teams/1", {
      name: "红狼",
      shortName: "REDX",
      logoUrl: null,
    });
    expect(await screen.findByText("已保存球队")).toBeInTheDocument();
  });

  test("删除球队 409 TEAM_IN_USE 显示引用提示且不可重试删除", async () => {
    mockedApiDelete.mockRejectedValue(
      new ApiError(409, "TEAM_IN_USE", "该球队被比赛或赛事引用，无法删除"),
    );
    const user = userEvent.setup();
    await renderPage();

    await user.click(screen.getByRole("button", { name: "删除球队 红狼" }));
    await user.click(screen.getByRole("button", { name: "确认删除" }));

    expect(
      await screen.findByText("该球队被比赛或赛事引用，无法删除"),
    ).toBeInTheDocument();
    expect(mockedApiDelete).toHaveBeenCalledWith("/api/admin/teams/1");
    expect(
      screen.queryByRole("button", { name: "确认删除" }),
    ).not.toBeInTheDocument();
  });

  test("删除球队成功：DELETE 后提示并刷新列表", async () => {
    mockedApiDelete.mockResolvedValue(undefined);
    const user = userEvent.setup();
    await renderPage();
    const fetchCallsBefore = vi.mocked(globalThis.fetch).mock.calls.length;

    await user.click(screen.getByRole("button", { name: "删除球队 蓝鹰" }));
    await user.click(screen.getByRole("button", { name: "确认删除" }));

    await waitFor(() =>
      expect(mockedApiDelete).toHaveBeenCalledWith("/api/admin/teams/2"),
    );
    expect(await screen.findByText("已删除球队")).toBeInTheDocument();
    await waitFor(() =>
      expect(vi.mocked(globalThis.fetch).mock.calls.length).toBeGreaterThan(
        fetchCallsBefore,
      ),
    );
  });
});

describe("admin/teams 球员 CRUD（015 AC-06..AC-08）", () => {
  test("展开球队显示球员列表（含档案 id 角标，AC-11）", async () => {
    await renderPage();
    await userEvent.click(
      screen.getByRole("button", { name: "查看 红狼 球员" }),
    );

    expect(await screen.findByText("张三")).toBeInTheDocument();
    expect(screen.getByText("李四")).toBeInTheDocument();
    expect(screen.getByText("#101")).toBeInTheDocument();
    expect(screen.getByText("#102")).toBeInTheDocument();
  });

  test("添加球员成功（选「新增球员」新建档案）：POST body 含 tournamentId 且无 playerId", async () => {
    mockedApiPost.mockResolvedValue({
      data: player(103, 1, "王五"),
    });
    const user = userEvent.setup();
    await renderPage();
    await user.click(screen.getByRole("button", { name: "查看 红狼 球员" }));
    await screen.findByText("张三");

    await user.click(screen.getByRole("button", { name: "添加球员" }));
    await user.selectOptions(screen.getByLabelText("参赛赛事"), "1");
    await user.type(screen.getByLabelText("姓名"), "王五");
    // combobox 出现「新增球员（创建新档案）」固定项
    await screen.findByRole("button", {
      name: /新增球员（创建新档案）/,
    });
    await user.click(
      screen.getByRole("button", { name: /新增球员（创建新档案）/ }),
    );
    await user.selectOptions(screen.getByLabelText("位置"), "FW");
    await user.type(screen.getByLabelText("号码"), "9");
    await user.click(screen.getByRole("button", { name: "创建球员" }));

    await waitFor(() => expect(mockedApiPost).toHaveBeenCalledTimes(1));
    const posted = mockedApiPost.mock.calls[0][1] as Record<string, unknown>;
    expect(posted).toMatchObject({
      tournamentId: 1,
      teamId: 1,
      name: "王五",
      position: "FW",
      number: 9,
      isStarter: false,
    });
    expect(posted).not.toHaveProperty("playerId");
    expect(await screen.findByText("已添加球员")).toBeInTheDocument();
  });

  test("019b: 添加球员填照片链接：POST body 含 photoUrl", async () => {
    mockedApiPost.mockResolvedValue({
      data: player(103, 1, "王五"),
    });
    const user = userEvent.setup();
    await renderPage();
    await user.click(screen.getByRole("button", { name: "查看 红狼 球员" }));
    await screen.findByText("张三");

    await user.click(screen.getByRole("button", { name: "添加球员" }));
    await user.selectOptions(screen.getByLabelText("参赛赛事"), "1");
    await user.type(screen.getByLabelText("姓名"), "王五");
    await screen.findByRole("button", {
      name: /新增球员（创建新档案）/,
    });
    await user.click(
      screen.getByRole("button", { name: /新增球员（创建新档案）/ }),
    );
    await user.type(
      screen.getByLabelText("照片链接"),
      "https://example.com/wangwu.jpg",
    );
    await user.selectOptions(screen.getByLabelText("位置"), "FW");
    await user.type(screen.getByLabelText("号码"), "9");
    await user.click(screen.getByRole("button", { name: "创建球员" }));

    await waitFor(() => expect(mockedApiPost).toHaveBeenCalledTimes(1));
    const posted = mockedApiPost.mock.calls[0][1] as Record<string, unknown>;
    expect(posted).toMatchObject({
      tournamentId: 1,
      teamId: 1,
      name: "王五",
      position: "FW",
      number: 9,
      isStarter: false,
      photoUrl: "https://example.com/wangwu.jpg",
    });
    expect(await screen.findByText("已添加球员")).toBeInTheDocument();
  });

  test("combobox：输入名字列出同名档案 + 参赛摘要（AC-11）", async () => {
    mockedApiPost.mockResolvedValue({ data: player(103, 1, "张三") });
    const user = userEvent.setup();
    await renderPage();
    await user.click(screen.getByRole("button", { name: "查看 红狼 球员" }));
    await screen.findByText("张三");

    await user.click(screen.getByRole("button", { name: "添加球员" }));
    const nameInput = screen.getByLabelText("姓名");
    await user.type(nameInput, "张三");

    // 防抖搜索后列出档案项 + 底部固定「新增球员」项
    expect(
      await screen.findByRole("button", { name: /新增球员（创建新档案）/ }),
    ).toBeInTheDocument();
    // 等待防抖搜索完成，档案项出现（按名字开头精确匹配，排除「编辑球员 张三」按钮）
    const archive = await screen.findByRole("button", { name: /^张三/ });
    expect(archive).toBeInTheDocument();
    // 摘要：赛事/队伍 #号码 位置
    expect(archive.textContent).toContain("示例超级杯/红狼 #8 MF");
    expect(archive.textContent).toContain("2026 世界杯/红狼 #10 FW");
  });

  test("combobox：选已有档案提交带 playerId（只建关联行，AC-11）", async () => {
    mockedApiPost.mockResolvedValue({ data: player(101, 1, "张三") });
    const user = userEvent.setup();
    await renderPage();
    await user.click(screen.getByRole("button", { name: "查看 红狼 球员" }));
    await screen.findByText("张三");

    await user.click(screen.getByRole("button", { name: "添加球员" }));
    await user.selectOptions(screen.getByLabelText("参赛赛事"), "1");
    await user.type(screen.getByLabelText("姓名"), "张三");
    await screen.findByRole("button", { name: /新增球员（创建新档案）/ });
    // 选档案项（排除底部新增项与「编辑球员 张三」按钮）
    const archive = await screen.findByRole("button", { name: /^张三/ });
    await user.click(archive);
    // 选档案后输入框回填档案名，combobox 收起
    expect(
      screen.queryByRole("button", { name: /新增球员（创建新档案）/ }),
    ).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("号码"), "8");
    await user.click(screen.getByRole("button", { name: "创建球员" }));

    await waitFor(() => expect(mockedApiPost).toHaveBeenCalledTimes(1));
    expect(mockedApiPost).toHaveBeenCalledWith("/api/admin/players", {
      tournamentId: 1,
      teamId: 1,
      name: "张三",
      position: "MF",
      number: 8,
      isStarter: false,
      playerId: 101,
    });
    expect(await screen.findByText("已添加球员")).toBeInTheDocument();
  });

  test("combobox：无结果时只显示「新增球员」项", async () => {
    const user = userEvent.setup();
    await renderPage();
    await user.click(screen.getByRole("button", { name: "查看 红狼 球员" }));
    await screen.findByText("张三");

    await user.click(screen.getByRole("button", { name: "添加球员" }));
    await user.type(screen.getByLabelText("姓名"), "查无此人");

    expect(
      await screen.findByRole("button", { name: /新增球员（创建新档案）/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /查无此人/ }),
    ).not.toBeInTheDocument();
  });

  test("添加球员 409 PLAYER_NUMBER_TAKEN 弹窗显示错误", async () => {
    mockedApiPost.mockRejectedValue(
      new ApiError(409, "PLAYER_NUMBER_TAKEN", "该号码已被同队球员使用"),
    );
    const user = userEvent.setup();
    await renderPage();
    await user.click(screen.getByRole("button", { name: "查看 红狼 球员" }));
    await screen.findByText("张三");

    await user.click(screen.getByRole("button", { name: "添加球员" }));
    await user.selectOptions(screen.getByLabelText("参赛赛事"), "1");
    await user.type(screen.getByLabelText("姓名"), "王五");
    await screen.findByRole("button", { name: /新增球员（创建新档案）/ });
    await user.click(
      screen.getByRole("button", { name: /新增球员（创建新档案）/ }),
    );
    await user.type(screen.getByLabelText("号码"), "8");
    await user.click(screen.getByRole("button", { name: "创建球员" }));

    expect(
      await screen.findByText("该号码已被同队球员使用"),
    ).toBeInTheDocument();
  });

  test("编辑球员成功：PATCH 不含 teamId", async () => {
    mockedApiPatch.mockResolvedValue({
      data: player(101, 1, "张三"),
    });
    const user = userEvent.setup();
    await renderPage();
    await user.click(screen.getByRole("button", { name: "查看 红狼 球员" }));
    await screen.findByText("张三");

    await user.click(screen.getByRole("button", { name: "编辑球员 张三" }));
    const numberInput = screen.getByLabelText("号码");
    await user.clear(numberInput);
    await user.type(numberInput, "10");
    await user.click(screen.getByRole("button", { name: "保存修改" }));

    await waitFor(() => expect(mockedApiPatch).toHaveBeenCalledTimes(1));
    expect(mockedApiPatch).toHaveBeenCalledWith("/api/admin/players/101", {
      name: "张三",
      position: "MF",
      number: 10,
      isStarter: true,
    });
    expect(mockedApiPatch.mock.calls[0][1]).not.toHaveProperty("teamId");
    expect(await screen.findByText("已保存球员")).toBeInTheDocument();
  });

  test("删除被引用球员：409 提示级联，确认后带 cascade 重试成功", async () => {
    mockedApiDelete.mockImplementation((path: string) => {
      if (path.includes("cascade=1")) return Promise.resolve(undefined);
      return Promise.reject(
        new ApiError(
          409,
          "PLAYER_IN_USE",
          "该球员存在于首发名单，确认后级联清除",
        ),
      );
    });
    const user = userEvent.setup();
    await renderPage();
    await user.click(screen.getByRole("button", { name: "查看 红狼 球员" }));
    await screen.findByText("张三");

    await user.click(screen.getByRole("button", { name: "删除球员 张三" }));
    await user.click(screen.getByRole("button", { name: "确认删除" }));

    expect(
      await screen.findByText("该球员存在于首发名单，确认后级联清除"),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "确认级联清除首发后删除" }),
    );

    await waitFor(() =>
      expect(mockedApiDelete).toHaveBeenCalledWith(
        "/api/admin/players/101?cascade=1",
      ),
    );
    expect(await screen.findByText("已删除球员")).toBeInTheDocument();
    expect(screen.queryByText("张三")).not.toBeInTheDocument();
  });

  test("删除未引用球员成功：DELETE 后刷新列表", async () => {
    mockedApiDelete.mockResolvedValue(undefined);
    const user = userEvent.setup();
    await renderPage();
    await user.click(screen.getByRole("button", { name: "查看 红狼 球员" }));
    await screen.findByText("张三");

    await user.click(screen.getByRole("button", { name: "删除球员 李四" }));
    await user.click(screen.getByRole("button", { name: "确认删除" }));

    await waitFor(() =>
      expect(mockedApiDelete).toHaveBeenCalledWith("/api/admin/players/102"),
    );
    expect(await screen.findByText("已删除球员")).toBeInTheDocument();
  });
});

describe("admin/teams 搜索（020 AC-06 / BR-06）", () => {
  function teamFetchUrls() {
    return vi
      .mocked(globalThis.fetch)
      .mock.calls.map((c) => String(c[0]))
      .filter((u) => u.startsWith("/api/teams"));
  }

  test("输入关键词：防抖 300ms 后请求带 q，列表按 q 过滤", async () => {
    const user = userEvent.setup();
    await renderPage();

    await user.type(
      screen.getByRole("searchbox", { name: "搜索球队" }),
      "红狼",
    );
    await waitFor(() =>
      expect(
        teamFetchUrls().some((u) => u.includes("q=%E7%BA%A2%E7%8B%BC")),
      ).toBe(true),
    );
    // 防抖合并：连续输入两个字符只触发一次带 q 的请求
    expect(teamFetchUrls().filter((u) => u.includes("q="))).toHaveLength(1);
    expect(screen.getByText("红狼")).toBeInTheDocument();
    expect(screen.queryByText("蓝鹰")).not.toBeInTheDocument();
  });

  test("清空搜索框：不带 q 重新请求，恢复全量列表", async () => {
    const user = userEvent.setup();
    await renderPage();
    const search = screen.getByRole("searchbox", { name: "搜索球队" });

    await user.type(search, "红");
    await waitFor(() =>
      expect(teamFetchUrls().some((u) => u.includes("q="))).toBe(true),
    );
    await waitFor(() =>
      expect(screen.queryByText("蓝鹰")).not.toBeInTheDocument(),
    );

    await user.clear(search);
    await waitFor(() =>
      expect(
        teamFetchUrls().some(
          (u) => u.includes("pageSize=20") && !u.includes("q="),
        ),
      ).toBe(true),
    );
    expect(await screen.findByText("蓝鹰")).toBeInTheDocument();
  });

  test("搜索无结果显示「没有匹配的球队」空态", async () => {
    const user = userEvent.setup();
    await renderPage();

    await user.type(
      screen.getByRole("searchbox", { name: "搜索球队" }),
      "不存在的队",
    );

    expect(await screen.findByText("没有匹配的球队")).toBeInTheDocument();
  });

  test("020 分页：多页数据渲染分页按钮并可跳转", async () => {
    const user = userEvent.setup();
    const manyTeams = Array.from({ length: 25 }, (_, i) =>
      team(i + 1, `球队${i + 1}`, `T${i + 1}`),
    );
    vi.spyOn(globalThis, "fetch").mockImplementation(
      (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith("/api/teams?")) {
          const u = new URL(url, "http://localhost");
          const q = u.searchParams.get("q") ?? "";
          const page = Number(u.searchParams.get("page") ?? "1");
          const pageSize = Number(u.searchParams.get("pageSize") ?? "20");
          const filtered = q
            ? manyTeams.filter((t) => t.name.includes(q))
            : manyTeams;
          const slice = filtered.slice((page - 1) * pageSize, page * pageSize);
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({
              data: slice,
              pagination: { page, pageSize, total: filtered.length },
            }),
          } as unknown as Response);
        }
        if (url.startsWith("/api/players?teamId=")) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({ data: [] }),
          } as unknown as Response);
        }
        return Promise.resolve({
          ok: false,
          status: 404,
          json: async () => ({}),
        } as unknown as Response);
      },
    );
    mockedUseUser.mockReturnValue(adminUser);
    render(
      <MemoryRouter initialEntries={["/admin/teams"]}>
        <AdminTeamsPage />
      </MemoryRouter>,
    );
    await screen.findByText("球队1");

    const page2 = screen.getByRole("button", { name: "第 2 页" });
    await user.click(page2);
    expect(await screen.findByText("球队21")).toBeInTheDocument();
    expect(screen.queryByText("球队1")).not.toBeInTheDocument();
  });

  test("搜索过滤后展开球员仍可用", async () => {
    const user = userEvent.setup();
    await renderPage();

    await user.type(
      screen.getByRole("searchbox", { name: "搜索球队" }),
      "红狼",
    );
    await waitFor(() =>
      expect(teamFetchUrls().some((u) => u.includes("q="))).toBe(true),
    );
    await screen.findByText("红狼");
    expect(screen.queryByText("蓝鹰")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "查看 红狼 球员" }));
    expect(await screen.findByText("张三")).toBeInTheDocument();
    expect(screen.getByText("李四")).toBeInTheDocument();
  });
});
