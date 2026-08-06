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

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function mockLoads() {
  mockedApiGet.mockImplementation((path: string) => {
    if (path.startsWith("/api/tournaments")) {
      return Promise.resolve({ data: tournaments } as never);
    }
    if (path.startsWith("/api/teams")) {
      return Promise.resolve({ data: teams } as never);
    }
    return Promise.reject(new Error("unexpected path")) as never;
  });
}

async function fillMatchForm() {
  await screen.findByRole("combobox", { name: "赛事" });
  await userEvent.selectOptions(screen.getByLabelText("赛事"), "1");
  await userEvent.selectOptions(screen.getByLabelText("主队"), "1");
  await userEvent.selectOptions(screen.getByLabelText("客队"), "2");
  fireEvent.change(screen.getByLabelText("开赛时间"), {
    target: { value: "2026-08-10T10:00" },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("CreateMatchModal 加载与渲染（017 AC-07）", () => {
  test("加载中显示骨架，加载完成后渲染表单", async () => {
    const tour = deferred<never>();
    const team = deferred<never>();
    mockedApiGet.mockImplementation((path: string) => {
      if (path.startsWith("/api/tournaments")) return tour.promise;
      if (path.startsWith("/api/teams")) return team.promise;
      return Promise.reject(new Error("unexpected path")) as never;
    });
    render(<CreateMatchModal onClose={vi.fn()} onSaved={vi.fn()} />);

    expect(screen.getByRole("status", { name: "加载中" })).toBeInTheDocument();

    tour.resolve({ data: tournaments } as never);
    team.resolve({ data: teams } as never);

    expect(
      await screen.findByRole("heading", { name: "新建比赛" }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByLabelText("赛事")).getByRole("option", {
        name: "2026 世界杯",
      }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByLabelText("主队")).getByRole("option", {
        name: "红狼",
      }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByLabelText("客队")).getByRole("option", {
        name: "蓝鹰",
      }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("开赛时间")).toBeInTheDocument();
  });

  test("下拉数据加载失败显示错误并可重试", async () => {
    mockedApiGet.mockRejectedValueOnce(new Error("network"));
    render(<CreateMatchModal onClose={vi.fn()} onSaved={vi.fn()} />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "加载赛事与球队失败",
    );

    mockLoads();
    await userEvent.click(screen.getByRole("button", { name: "重试" }));
    expect(
      await screen.findByRole("combobox", { name: "赛事" }),
    ).toBeInTheDocument();
  });
});

describe("CreateMatchModal 表单校验（017 AC-07）", () => {
  test("未选择赛事、球队或时间时提交按钮禁用", async () => {
    mockLoads();
    render(<CreateMatchModal onClose={vi.fn()} onSaved={vi.fn()} />);
    await screen.findByRole("combobox", { name: "赛事" });

    expect(screen.getByRole("button", { name: "创建比赛" })).toBeDisabled();
  });

  test("仅选择赛事后提交仍禁用", async () => {
    mockLoads();
    render(<CreateMatchModal onClose={vi.fn()} onSaved={vi.fn()} />);
    await screen.findByRole("combobox", { name: "赛事" });
    await userEvent.selectOptions(screen.getByLabelText("赛事"), "1");

    expect(screen.getByRole("button", { name: "创建比赛" })).toBeDisabled();
  });

  test("主队选择后，客队下拉排除该队", async () => {
    mockLoads();
    render(<CreateMatchModal onClose={vi.fn()} onSaved={vi.fn()} />);
    await screen.findByRole("combobox", { name: "赛事" });
    await userEvent.selectOptions(screen.getByLabelText("主队"), "1");

    const away = screen.getByLabelText("客队");
    expect(
      within(away).queryByRole("option", { name: "红狼" }),
    ).not.toBeInTheDocument();
    expect(
      within(away).getByRole("option", { name: "蓝鹰" }),
    ).toBeInTheDocument();
    expect(
      within(away).getByRole("option", { name: "绿虎" }),
    ).toBeInTheDocument();
  });
});

describe("CreateMatchModal 快捷新建赛事（017 AC-07）", () => {
  test("展开内联表单，提交成功后自动选中并出现在下拉", async () => {
    mockLoads();
    mockedApiPost.mockResolvedValueOnce({
      data: {
        id: 9,
        name: "2027 欧洲杯",
        year: "2027",
        country: "德国",
        createdAt: "",
      },
    } as never);
    render(<CreateMatchModal onClose={vi.fn()} onSaved={vi.fn()} />);
    await screen.findByRole("combobox", { name: "赛事" });

    await userEvent.click(screen.getByRole("button", { name: "新建赛事" }));
    await userEvent.type(screen.getByLabelText("赛事名称"), "2027 欧洲杯");
    await userEvent.type(screen.getByLabelText("年份"), "2027");
    await userEvent.type(screen.getByLabelText("举办国"), "德国");
    await userEvent.click(screen.getByRole("button", { name: "创建赛事" }));

    await waitFor(() =>
      expect(mockedApiPost).toHaveBeenCalledWith("/api/admin/tournaments", {
        name: "2027 欧洲杯",
        year: "2027",
        country: "德国",
      }),
    );
    const tournament = screen.getByLabelText("赛事");
    await waitFor(() =>
      expect((tournament as HTMLSelectElement).value).toBe("9"),
    );
    expect(
      within(tournament).getByRole("option", { name: "2027 欧洲杯" }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("赛事名称")).not.toBeInTheDocument();
  });

  test("赛事重名显示提示且不关闭折叠区", async () => {
    mockLoads();
    mockedApiPost.mockRejectedValueOnce(
      new ApiError(409, "TOURNAMENT_NAME_TAKEN", "赛事名称已存在"),
    );
    render(<CreateMatchModal onClose={vi.fn()} onSaved={vi.fn()} />);
    await screen.findByRole("combobox", { name: "赛事" });

    await userEvent.click(screen.getByRole("button", { name: "新建赛事" }));
    await userEvent.type(screen.getByLabelText("赛事名称"), "2026 世界杯");
    await userEvent.click(screen.getByRole("button", { name: "创建赛事" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "赛事名称已存在",
    );
    expect(screen.getByLabelText("赛事名称")).toBeInTheDocument();
  });
});

describe("CreateMatchModal 创建比赛（017 AC-07）", () => {
  test("填写完整表单提交成功并触发 onSaved", async () => {
    mockLoads();
    const onSaved = vi.fn();
    mockedApiPost.mockResolvedValueOnce({
      data: {
        id: 7,
        tournamentId: 1,
        homeTeamId: 1,
        awayTeamId: 2,
        kickoffAt: "2026-08-10T10:00:00.000Z",
        status: "scheduled",
        homeScore: null,
        awayScore: null,
        penaltyWinnerTeamId: null,
        penaltyHomeScore: null,
        penaltyAwayScore: null,
        stage: "小组赛 A 组",
        round: null,
        createdAt: "",
      },
    } as never);
    render(<CreateMatchModal onClose={vi.fn()} onSaved={onSaved} />);
    await fillMatchForm();
    await userEvent.type(screen.getByLabelText("阶段"), "小组赛 A 组");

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

  test("重复比赛返回 409 显示提示", async () => {
    mockLoads();
    mockedApiPost.mockRejectedValueOnce(
      new ApiError(409, "MATCH_DUPLICATE", "该比赛已存在"),
    );
    const onSaved = vi.fn();
    render(<CreateMatchModal onClose={vi.fn()} onSaved={onSaved} />);
    await fillMatchForm();

    await userEvent.click(screen.getByRole("button", { name: "创建比赛" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("该比赛已存在");
    expect(onSaved).not.toHaveBeenCalled();
  });

  test("其他错误显示后端 message", async () => {
    mockLoads();
    mockedApiPost.mockRejectedValueOnce(
      new ApiError(400, "INVALID_MATCH", "开赛时间格式不正确"),
    );
    render(<CreateMatchModal onClose={vi.fn()} onSaved={vi.fn()} />);
    await fillMatchForm();

    await userEvent.click(screen.getByRole("button", { name: "创建比赛" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "开赛时间格式不正确",
    );
  });
});
