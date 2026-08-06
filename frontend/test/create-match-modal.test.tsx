import { describe, test, expect, vi, beforeEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CreateMatchModal } from "@/components/CreateMatchModal";
import { apiGet, apiPost } from "@/lib/api.client";
import { ApiError } from "@/lib/api-error";

vi.mock("@/lib/api.client", () => ({ apiGet: vi.fn(), apiPost: vi.fn() }));

const mockedApiGet = vi.mocked(apiGet);
const mockedApiPost = vi.mocked(apiPost);

const tournaments = [
  { id: 1, name: "2026 世界杯", year: "2026", country: "USA", createdAt: "" },
  { id: 2, name: "2025 亚洲杯", year: "2025", country: null, createdAt: "" },
];
const teams = [
  { id: 1, name: "红狼", shortName: "RED", logoUrl: null, createdAt: "" },
  { id: 2, name: "蓝鹰", shortName: "BLU", logoUrl: null, createdAt: "" },
  { id: 3, name: "绿虎", shortName: "GRN", logoUrl: null, createdAt: "" },
];
const qualified = { teams, pendingCount: 0, pendingMessage: "" };

function mockLoads() {
  mockedApiGet.mockImplementation((path: string) => {
    if (path.startsWith("/api/tournaments")) {
      return Promise.resolve({ data: tournaments } as never);
    }
    return Promise.reject(new Error("unexpected path")) as never;
  });
}

/** mock 原生 fetch：赛事球队列表 + 晋级候选 */
function mockFetch() {
  vi.spyOn(globalThis, "fetch").mockImplementation(
    (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/qualified-teams")) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ data: qualified }),
        } as Response);
      }
      if (url.includes("/teams?pageSize=100") || url.includes("/teams")) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              data: { list: teams, pagination: { total: 3 } },
            }),
        } as Response);
      }
      return Promise.resolve({
        ok: false,
        json: () => Promise.resolve({}),
      } as Response);
    },
  );
}

async function fillMatchForm() {
  await screen.findByRole("combobox", { name: "赛事" });
  await userEvent.selectOptions(screen.getByLabelText("赛事"), "1");
  await waitFor(() =>
    expect(screen.getByLabelText("主队")).toBeInTheDocument(),
  );
  await userEvent.selectOptions(screen.getByLabelText("主队"), "1");
  await userEvent.selectOptions(screen.getByLabelText("客队"), "2");
  fireEvent.change(screen.getByLabelText("开赛时间"), {
    target: { value: "2026-08-10T10:00" },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe("CreateMatchModal 加载与渲染（017b AC-08）", () => {
  test("加载完成后渲染赛事/阶段/主客队/时间表单", async () => {
    mockLoads();
    mockFetch();
    render(<CreateMatchModal onClose={vi.fn()} onSaved={vi.fn()} />);

    expect(
      await screen.findByRole("combobox", { name: "赛事" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("阶段")).toBeInTheDocument();
    expect(screen.getByLabelText("开赛时间")).toBeInTheDocument();
    // 阶段下拉含淘汰赛枚举
    const stage = screen.getByLabelText("阶段") as HTMLSelectElement;
    expect(
      within(stage).getByRole("option", { name: "小组赛（自定义）" }),
    ).toBeInTheDocument();
    expect(
      within(stage).getByRole("option", { name: "Round of 16" }),
    ).toBeInTheDocument();
    expect(
      within(stage).getByRole("option", { name: "Final" }),
    ).toBeInTheDocument();
  });

  test("下拉数据加载失败显示错误并可重试", async () => {
    mockedApiGet.mockRejectedValueOnce(new Error("network"));
    render(<CreateMatchModal onClose={vi.fn()} onSaved={vi.fn()} />);

    expect(await screen.findByRole("alert")).toHaveTextContent("加载赛事失败");

    mockLoads();
    mockFetch();
    await userEvent.click(screen.getByRole("button", { name: "重试" }));
    expect(
      await screen.findByRole("combobox", { name: "赛事" }),
    ).toBeInTheDocument();
  });
});

describe("CreateMatchModal 阶段与候选过滤（017b AC-08）", () => {
  test("小组赛（自定义）显示阶段名输入框，主客队来自赛事球队", async () => {
    mockLoads();
    mockFetch();
    render(<CreateMatchModal onClose={vi.fn()} onSaved={vi.fn()} />);
    await screen.findByRole("combobox", { name: "赛事" });

    await userEvent.selectOptions(screen.getByLabelText("赛事"), "1");
    await waitFor(() =>
      expect(screen.getByLabelText("小组赛阶段名称")).toBeInTheDocument(),
    );
    await waitFor(() =>
      expect(
        within(screen.getByLabelText("主队")).getByRole("option", {
          name: "红狼",
        }),
      ).toBeInTheDocument(),
    );
    await userEvent.selectOptions(screen.getByLabelText("主队"), "1");
    expect(
      within(screen.getByLabelText("客队")).queryByRole("option", {
        name: "红狼",
      }),
    ).not.toBeInTheDocument();
  });

  test("淘汰赛阶段：拉晋级候选，默认仅显示候选球队，可切换全部", async () => {
    mockLoads();
    mockFetch();
    render(<CreateMatchModal onClose={vi.fn()} onSaved={vi.fn()} />);
    await screen.findByRole("combobox", { name: "赛事" });
    await userEvent.selectOptions(screen.getByLabelText("赛事"), "1");

    await userEvent.selectOptions(screen.getByLabelText("阶段"), "Round of 16");
    await waitFor(() =>
      expect(screen.getByText("仅显示晋级候选球队")).toBeInTheDocument(),
    );
    expect(screen.getByText("切换为全部球队")).toBeInTheDocument();
    // 候选 mock 与赛事球队一致时，选项都在
    expect(
      within(screen.getByLabelText("主队")).getByRole("option", {
        name: "蓝鹰",
      }),
    ).toBeInTheDocument();
  });

  test("候选不全显示 pending 提示", async () => {
    mockLoads();
    vi.spyOn(globalThis, "fetch").mockImplementation(
      (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/qualified-teams")) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                data: {
                  teams: [teams[0]],
                  pendingCount: 2,
                  pendingMessage: "还有 2 场上轮比赛未录比分，晋级球队未确定",
                },
              }),
          } as Response);
        }
        if (url.includes("/teams")) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                data: { list: teams, pagination: { total: 3 } },
              }),
          } as Response);
        }
        return Promise.resolve({
          ok: false,
          json: () => Promise.resolve({}),
        } as Response);
      },
    );
    render(<CreateMatchModal onClose={vi.fn()} onSaved={vi.fn()} />);
    await screen.findByRole("combobox", { name: "赛事" });
    await userEvent.selectOptions(screen.getByLabelText("赛事"), "1");
    await userEvent.selectOptions(
      screen.getByLabelText("阶段"),
      "Quarterfinals",
    );

    expect(
      await screen.findByText(/还有 2 场上轮比赛未录比分/),
    ).toBeInTheDocument();
  });
});

describe("CreateMatchModal 创建比赛（017/017b AC）", () => {
  test("小组赛自定义阶段提交成功并触发 onSaved", async () => {
    mockLoads();
    mockFetch();
    const onSaved = vi.fn();
    mockedApiPost.mockResolvedValueOnce({ data: {} } as never);
    render(<CreateMatchModal onClose={vi.fn()} onSaved={onSaved} />);
    await fillMatchForm();
    await userEvent.type(
      screen.getByLabelText("小组赛阶段名称"),
      "小组赛 A 组",
    );

    await userEvent.click(screen.getByRole("button", { name: "创建比赛" }));

    await waitFor(() =>
      expect(mockedApiPost).toHaveBeenCalledWith(
        "/api/admin/matches",
        expect.objectContaining({
          tournamentId: 1,
          homeTeamId: 1,
          awayTeamId: 2,
          kickoffAt: expect.stringMatching(/^2026-08-10T/),
          stage: "小组赛 A 组",
        }),
      ),
    );
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  test("重复比赛返回 409 MATCH_DUPLICATE 显示提示", async () => {
    mockLoads();
    mockFetch();
    mockedApiPost.mockRejectedValueOnce(
      new ApiError(409, "MATCH_DUPLICATE", "该比赛已存在"),
    );
    render(<CreateMatchModal onClose={vi.fn()} onSaved={vi.fn()} />);
    await fillMatchForm();

    await userEvent.click(screen.getByRole("button", { name: "创建比赛" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("该比赛已存在");
  });

  test("阶段锁定返回 409 MATCH_STAGE_LOCKED 显示提示", async () => {
    mockLoads();
    mockFetch();
    mockedApiPost.mockRejectedValueOnce(
      new ApiError(409, "MATCH_STAGE_LOCKED", "该阶段比赛已开始，无法新增"),
    );
    render(<CreateMatchModal onClose={vi.fn()} onSaved={vi.fn()} />);
    await fillMatchForm();

    await userEvent.click(screen.getByRole("button", { name: "创建比赛" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "该阶段比赛已开始，无法新增",
    );
  });
});
