import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TournamentFormModal } from "@/components/TournamentFormModal";
import { ManageTeamsModal } from "@/components/ManageTeamsModal";
import { apiPost } from "@/lib/api.client";
import { ApiError } from "@/lib/api-error";

vi.mock("@/lib/api.client", () => ({ apiPost: vi.fn() }));
const mockedApiPost = vi.mocked(apiPost);

const tournament = {
  id: 1,
  name: "2025 世界杯",
  year: "2025",
  country: "CN",
  createdAt: "",
};

const teams = [
  { id: 1, name: "红狼", shortName: "RED", logoUrl: null, createdAt: "" },
  { id: 2, name: "蓝鹰", shortName: "BLU", logoUrl: null, createdAt: "" },
  { id: 3, name: "绿虎", shortName: "GRN", logoUrl: null, createdAt: "" },
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe("TournamentFormModal（017b AC-08）", () => {
  test("填写名称/年份/国家提交成功并回调", async () => {
    mockedApiPost.mockResolvedValueOnce({
      data: {
        id: 9,
        name: "2027 欧洲杯",
        year: "2027",
        country: "德国",
        createdAt: "",
      },
    } as never);
    const onCreated = vi.fn();
    render(<TournamentFormModal onClose={vi.fn()} onCreated={onCreated} />);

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
    expect(onCreated).toHaveBeenCalledWith(
      expect.objectContaining({ id: 9, name: "2027 欧洲杯" }),
    );
  });

  test("赛事名必填提示", async () => {
    render(<TournamentFormModal onClose={vi.fn()} onCreated={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "创建赛事" }));
    expect(screen.getByRole("alert")).toHaveTextContent("请输入赛事名称");
    expect(mockedApiPost).not.toHaveBeenCalled();
  });

  test("重名 409 显示提示", async () => {
    mockedApiPost.mockRejectedValueOnce(
      new ApiError(409, "TOURNAMENT_NAME_TAKEN", "赛事名称已存在"),
    );
    render(<TournamentFormModal onClose={vi.fn()} onCreated={vi.fn()} />);
    await userEvent.type(screen.getByLabelText("赛事名称"), "2026 世界杯");
    await userEvent.click(screen.getByRole("button", { name: "创建赛事" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "赛事名称已存在",
    );
  });
});

describe("ManageTeamsModal（017b BR-05）", () => {
  function mockFetch(initial: number[]) {
    vi.spyOn(globalThis, "fetch").mockImplementation(
      (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/admin/tournaments/1/teams")) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                data: teams.filter((t) => initial.includes(t.id)),
              }),
          } as Response);
        }
        if (url.includes("/api/teams")) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({ data: teams }),
          } as Response);
        }
        if (url.includes("/api/tournaments")) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({ data: [tournament] }),
          } as Response);
        }
        return Promise.resolve({
          ok: false,
          json: () => Promise.resolve({}),
        } as Response);
      },
    );
  }

  test("展示已选球队，取消勾选后保存提交全量替换", async () => {
    mockFetch([1, 2]);
    const onSaved = vi.fn();
    render(
      <ManageTeamsModal
        tournament={tournament}
        onClose={vi.fn()}
        onSaved={onSaved}
      />,
    );

    await waitFor(() =>
      expect(screen.getByRole("checkbox", { name: "选择 红狼" })).toBeChecked(),
    );
    expect(screen.getByRole("checkbox", { name: "选择 蓝鹰" })).toBeChecked();
    expect(
      screen.getByRole("checkbox", { name: "选择 绿虎" }),
    ).not.toBeChecked();

    await userEvent.click(screen.getByRole("checkbox", { name: "选择 蓝鹰" }));
    await userEvent.click(screen.getByRole("button", { name: "保存球队" }));

    await waitFor(() =>
      expect(globalThis.fetch).toHaveBeenCalledWith(
        "/api/admin/tournaments/1/teams",
        expect.objectContaining({
          method: "PUT",
          body: JSON.stringify({ teamIds: [1] }),
        }),
      ),
    );
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  test("移除被比赛引用的球队显示 409 提示", async () => {
    mockFetch([1, 2]);
    const fetchMock = vi.spyOn(globalThis, "fetch");
    fetchMock.mockImplementation(
      (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (
          url.includes("/api/admin/tournaments/1/teams") &&
          init?.method === "PUT"
        ) {
          return Promise.resolve({
            ok: false,
            status: 409,
            json: () =>
              Promise.resolve({
                error: {
                  code: "TEAM_IN_USE",
                  message: "该球队已被比赛引用，无法从赛事移除",
                },
              }),
          } as Response);
        }
        if (url.includes("/api/admin/tournaments/1/teams")) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({ data: [teams[0], teams[1]] }),
          } as Response);
        }
        if (url.includes("/api/teams")) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({ data: teams }),
          } as Response);
        }
        return Promise.resolve({
          ok: false,
          json: () => Promise.resolve({}),
        } as Response);
      },
    );
    render(
      <ManageTeamsModal
        tournament={tournament}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );
    await waitFor(() =>
      expect(screen.getByRole("checkbox", { name: "选择 红狼" })).toBeChecked(),
    );
    await userEvent.click(screen.getByRole("button", { name: "保存球队" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "该球队已被比赛引用，无法从赛事移除",
    );
  });

  test("未传赛事时先选择赛事再加载", async () => {
    mockFetch([1]);
    render(<ManageTeamsModal onClose={vi.fn()} onSaved={vi.fn()} />);
    const select = await screen.findByLabelText("赛事");
    await userEvent.selectOptions(select, "1");
    await waitFor(() =>
      expect(screen.getByRole("checkbox", { name: "选择 红狼" })).toBeChecked(),
    );
  });
});
