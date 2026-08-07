import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/lib/api-error";
import type { AdminPlayerArchive, Tournament } from "@/lib/types";

vi.mock("@/lib/auth-context", () => ({ useUser: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/api.client", () => ({
  apiPost: vi.fn(),
  apiPatch: vi.fn(),
  apiDelete: vi.fn(),
}));

import { useUser } from "@/lib/auth-context";
import { apiPost, apiPatch, apiDelete } from "@/lib/api.client";
import AdminPlayersPage from "@/app/admin/players/page";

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

const tournaments: Tournament[] = [
  { id: 1, name: "示例超级杯", year: "2026", country: "CN", createdAt: "" },
  { id: 2, name: "2026 世界杯", year: "2026", country: "US", createdAt: "" },
];

const p1: AdminPlayerArchive = {
  id: 1,
  name: "张三",
  photoUrl: "/photos/zhangsan.jpg",
  summary: [
    {
      linkId: 11,
      tournamentId: 1,
      tournamentName: "示例超级杯",
      teamId: 1,
      teamName: "红狼",
      number: 8,
      position: "MF",
      isStarter: true,
    },
    {
      linkId: 12,
      tournamentId: 2,
      tournamentName: "2026 世界杯",
      teamId: 2,
      teamName: "蓝鹰",
      number: 10,
      position: "FW",
      isStarter: false,
    },
  ],
};
const p2: AdminPlayerArchive = {
  id: 2,
  name: "李四",
  photoUrl: null,
  summary: [],
};
const p3: AdminPlayerArchive = {
  id: 3,
  name: "王五",
  photoUrl: null,
  summary: [],
};

function mockFetchAdmin() {
  const spy = vi.spyOn(globalThis, "fetch");
  spy.mockImplementation((input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/api/admin/tournaments/1/teams")) {
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({
          data: [
            {
              id: 1,
              name: "红狼",
              shortName: "RED",
              logoUrl: null,
              createdAt: "",
            },
            {
              id: 2,
              name: "蓝鹰",
              shortName: "BLU",
              logoUrl: null,
              createdAt: "",
            },
          ],
        }),
      } as unknown as Response);
    }
    if (url.includes("/api/admin/tournaments/2/teams")) {
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({ data: [] }),
      } as unknown as Response);
    }
    if (url.includes("/api/tournaments")) {
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({ data: tournaments }),
      } as unknown as Response);
    }
    if (url.includes("/api/admin/players")) {
      const query = new URL(url, "http://localhost").searchParams;
      const q = query.get("q") ?? "";
      const page = Number(query.get("page") ?? "1");
      const data = q ? [p1] : page === 2 ? [p3] : [p1, p2];
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({
          data,
          pagination: { page, pageSize: 20, total: 25 },
        }),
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
  render(<AdminPlayersPage />);
  await screen.findByText("张三");
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("admin/players 列表（019b AC-07）", () => {
  test("列表渲染：PhotoAvatar、姓名、N 项参赛、分页", async () => {
    await renderPage();

    expect(screen.getByText("张三")).toBeInTheDocument();
    expect(screen.getByText("李四")).toBeInTheDocument();
    expect(screen.getByText("2 项参赛")).toBeInTheDocument();
    expect(screen.getByText("0 项参赛")).toBeInTheDocument();
    const imgs = document.querySelectorAll("img");
    expect(imgs.length).toBe(1);
    expect(imgs[0]).toHaveAttribute("src", "/photos/zhangsan.jpg");
    expect(screen.getByRole("button", { name: "第 2 页" })).toBeInTheDocument();
  });

  test("搜索防抖后携带 q 重新请求（page 重置为 1）", async () => {
    const user = userEvent.setup();
    await renderPage();

    await user.type(screen.getByLabelText("搜索球员"), "张三");

    await waitFor(() => {
      const calls = vi.mocked(globalThis.fetch).mock.calls;
      const listCall = calls.find((c) => String(c[0]).includes("q="));
      expect(listCall).toBeTruthy();
      expect(String(listCall![0])).toContain("q=%E5%BC%A0%E4%B8%89");
    });
    expect(await screen.findByText("张三")).toBeInTheDocument();
    expect(screen.queryByText("李四")).not.toBeInTheDocument();
  });

  test("点击第 2 页重新请求 page=2", async () => {
    const user = userEvent.setup();
    await renderPage();

    await user.click(screen.getByRole("button", { name: "第 2 页" }));

    await waitFor(() => {
      const calls = vi.mocked(globalThis.fetch).mock.calls;
      const listCall = calls.find((c) => String(c[0]).includes("page=2"));
      expect(listCall).toBeTruthy();
    });
    expect(await screen.findByText("王五")).toBeInTheDocument();
  });
});

describe("admin/players 新增/编辑档案（019b AC-02/AC-03）", () => {
  test("新增档案（纯档案）：POST body 仅姓名，无关联字段", async () => {
    mockedApiPost.mockResolvedValue({ data: p3 });
    const user = userEvent.setup();
    await renderPage();

    await user.click(screen.getByRole("button", { name: "新增档案" }));
    await user.type(screen.getByLabelText("姓名"), "王五");
    await user.click(screen.getByRole("button", { name: "创建档案" }));

    await waitFor(() => expect(mockedApiPost).toHaveBeenCalledTimes(1));
    const posted = mockedApiPost.mock.calls[0][1] as Record<string, unknown>;
    expect(posted).toMatchObject({ name: "王五" });
    expect(posted).not.toHaveProperty("tournamentId");
    expect(posted).not.toHaveProperty("teamId");
    expect(await screen.findByText("已创建档案")).toBeInTheDocument();
  });

  test("新增档案（带首次关联）：选赛事后队伍按赛事加载，POST body 含关联且无 playerId", async () => {
    mockedApiPost.mockResolvedValue({ data: p3 });
    const user = userEvent.setup();
    await renderPage();

    await user.click(screen.getByRole("button", { name: "新增档案" }));
    await user.type(screen.getByLabelText("姓名"), "王五");
    await user.selectOptions(screen.getByLabelText("关联赛事"), "1");
    await user.selectOptions(await screen.findByLabelText("关联队伍"), "1");
    await user.type(screen.getByLabelText("关联号码"), "9");
    await user.click(screen.getByRole("button", { name: "创建档案" }));

    await waitFor(() => expect(mockedApiPost).toHaveBeenCalledTimes(1));
    const posted = mockedApiPost.mock.calls[0][1] as Record<string, unknown>;
    expect(posted).toMatchObject({
      name: "王五",
      tournamentId: 1,
      teamId: 1,
      position: "MF",
      number: 9,
      isStarter: false,
    });
    expect(posted).not.toHaveProperty("playerId");
  });

  test("编辑档案：PATCH 姓名+照片链接", async () => {
    mockedApiPatch.mockResolvedValue({
      data: { ...p1, name: "张三丰", photoUrl: "https://example.com/zsf.jpg" },
    });
    const user = userEvent.setup();
    await renderPage();

    await user.click(screen.getByRole("button", { name: "编辑球员 张三" }));
    const nameInput = screen.getByLabelText("姓名");
    await user.clear(nameInput);
    await user.type(nameInput, "张三丰");
    const photoInput = screen.getByLabelText("照片链接");
    await user.clear(photoInput);
    await user.type(photoInput, "https://example.com/zsf.jpg");
    await user.click(screen.getByRole("button", { name: "保存修改" }));

    await waitFor(() => expect(mockedApiPatch).toHaveBeenCalledTimes(1));
    expect(mockedApiPatch).toHaveBeenCalledWith("/api/admin/players/1", {
      name: "张三丰",
      photoUrl: "https://example.com/zsf.jpg",
    });
    expect(await screen.findByText("已保存档案")).toBeInTheDocument();
  });
});

describe("admin/players 删除档案（019b AC-06）", () => {
  test("删除被引用档案：409 提示级联，确认后带 cascade 重试成功", async () => {
    mockedApiDelete.mockImplementation((path: string) => {
      if (path.includes("cascade=1")) return Promise.resolve(undefined);
      return Promise.reject(
        new ApiError(
          409,
          "PLAYER_IN_USE",
          "该球员存在于首发或关联中，确认后级联清除",
        ),
      );
    });
    const user = userEvent.setup();
    await renderPage();

    await user.click(screen.getByRole("button", { name: "删除球员 李四" }));
    await user.click(screen.getByRole("button", { name: "确认删除" }));

    expect(
      await screen.findByText("该球员存在于首发或关联中，确认后级联清除"),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "确认级联清除后删除" }),
    );

    await waitFor(() =>
      expect(mockedApiDelete).toHaveBeenCalledWith(
        "/api/admin/players/2?cascade=1",
      ),
    );
    expect(await screen.findByText("已删除档案")).toBeInTheDocument();
  });
});

describe("admin/players 参赛关联弹窗（019b AC-04/AC-05）", () => {
  async function openLinksModal(
    user: ReturnType<typeof userEvent.setup>,
    name: string,
  ) {
    await user.click(screen.getByRole("button", { name: `参赛关联 ${name}` }));
  }

  test("展示当前关联：赛事/队伍链接 + #号码 + 位置 + 首发徽章", async () => {
    const user = userEvent.setup();
    await renderPage();
    await openLinksModal(user, "张三");

    expect(await screen.findByText("示例超级杯")).toBeInTheDocument();
    expect(screen.getByText("红狼")).toBeInTheDocument();
    expect(screen.getByText("#8")).toBeInTheDocument();
    expect(screen.getByText("MF")).toBeInTheDocument();
    expect(screen.getByText("首发")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /示例超级杯/ })).toHaveAttribute(
      "href",
      "/tournaments/1",
    );
    expect(screen.getByRole("link", { name: /红狼/ })).toHaveAttribute(
      "href",
      "/teams/1",
    );
  });

  test("空关联显示「暂无参赛关联」", async () => {
    const user = userEvent.setup();
    await renderPage();
    await openLinksModal(user, "李四");

    expect(await screen.findByText("暂无参赛关联")).toBeInTheDocument();
  });

  test("移除关联：confirm 后 DELETE player-links/{linkId}", async () => {
    mockedApiDelete.mockResolvedValue(undefined);
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    const user = userEvent.setup();
    await renderPage();
    await openLinksModal(user, "张三");
    await screen.findByText("示例超级杯");

    await user.click(screen.getByRole("button", { name: "移除 红狼 关联" }));

    await waitFor(() =>
      expect(mockedApiDelete).toHaveBeenCalledWith(
        "/api/admin/player-links/11",
      ),
    );
    expect(confirmSpy).toHaveBeenCalled();
    expect(await screen.findByText("已移除关联")).toBeInTheDocument();
  });

  test("添加关联：选赛事后队伍下拉仅加载该赛事球队，POST 带 playerId", async () => {
    mockedApiPost.mockResolvedValue({
      data: {
        id: 1,
        tournamentId: 2,
        teamId: 2,
        name: "张三",
        position: "DF",
        number: 7,
        isStarter: false,
        createdAt: "",
      },
    });
    const user = userEvent.setup();
    await renderPage();
    await openLinksModal(user, "张三");
    await screen.findByText("示例超级杯");

    await user.selectOptions(screen.getByLabelText("赛事"), "1");
    const teamSelect = await screen.findByLabelText("队伍");
    expect(
      Array.from(teamSelect.querySelectorAll("option")).map(
        (o) => o.textContent,
      ),
    ).toEqual(expect.arrayContaining(["红狼", "蓝鹰"]));
    await user.selectOptions(teamSelect, "1");
    await user.type(screen.getByLabelText("号码"), "7");
    await user.click(screen.getByRole("button", { name: "添加关联" }));

    await waitFor(() => expect(mockedApiPost).toHaveBeenCalledTimes(1));
    expect(mockedApiPost).toHaveBeenCalledWith("/api/admin/players", {
      playerId: 1,
      tournamentId: 1,
      teamId: 1,
      name: "张三",
      position: "MF",
      number: 7,
      isStarter: false,
    });
  });

  test("所选赛事无球队：提示先管理赛事球队，队伍下拉不可选", async () => {
    const user = userEvent.setup();
    await renderPage();
    await openLinksModal(user, "张三");
    await screen.findByText("示例超级杯");

    await user.selectOptions(screen.getByLabelText("赛事"), "2");

    expect(
      await screen.findByText("该赛事暂无球队，请先管理赛事球队"),
    ).toBeInTheDocument();
  });

  test("添加关联 409 PLAYER_NUMBER_TAKEN：弹窗显示错误不关闭", async () => {
    mockedApiPost.mockRejectedValue(
      new ApiError(409, "PLAYER_NUMBER_TAKEN", "该号码已被同队球员使用"),
    );
    const user = userEvent.setup();
    await renderPage();
    await openLinksModal(user, "张三");
    await screen.findByText("示例超级杯");

    await user.selectOptions(screen.getByLabelText("赛事"), "1");
    const teamSelect = await screen.findByLabelText("队伍");
    await user.selectOptions(teamSelect, "1");
    await user.type(screen.getByLabelText("号码"), "8");
    await user.click(screen.getByRole("button", { name: "添加关联" }));

    expect(
      await screen.findByText("该号码已被同队球员使用"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "添加关联" }),
    ).toBeInTheDocument();
  });
});
