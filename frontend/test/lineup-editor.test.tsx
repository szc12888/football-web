import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LineupEditor } from "@/components/LineupEditor";
import type {
  Match,
  MatchStatus,
  Player,
  PlayerPosition,
  TeamDetail,
} from "@/lib/types";

const makeMatch = (status: MatchStatus = "scheduled"): Match => ({
  id: 1,
  tournamentId: 1,
  homeTeamId: 1,
  awayTeamId: 2,
  kickoffAt: "2026-08-10T10:00:00Z",
  status,
  homeScore: null,
  awayScore: null,
  penaltyWinnerTeamId: null,
  penaltyHomeScore: null,
  penaltyAwayScore: null,
  stage: "Group A",
  round: "1",
  createdAt: "",
});

const makePlayer = (
  id: number,
  teamId: number,
  name: string,
  position: PlayerPosition = "MF",
  number = id % 100,
): Player => ({
  id,
  tournamentId: 1,
  teamId,
  name,
  position,
  number,
  isStarter: true,
  createdAt: "",
});

const homePlayers = Array.from({ length: 14 }, (_, i) =>
  makePlayer(101 + i, 1, `主队球员${i + 1}`),
);
const awayPlayers = Array.from({ length: 11 }, (_, i) =>
  makePlayer(201 + i, 2, `客队球员${i + 1}`),
);

const teamDetail = (id: number, players: Player[]): TeamDetail => ({
  id,
  name: id === 1 ? "红狼" : "蓝鹰",
  shortName: id === 1 ? "RED" : "BLU",
  logoUrl: null,
  createdAt: "",
  tournaments: [],
  players: [{ tournamentId: 1, tournamentName: "示例超级杯", players }],
});

type FetchOpts = {
  starters?: Player[];
  matchStatus?: MatchStatus;
  putStatus?: number;
  putBody?: unknown;
};

function mockFetchEditor(opts: FetchOpts = {}) {
  vi.spyOn(globalThis, "fetch").mockImplementation(
    (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "POST") {
        // 017c：AddPlayerForm 添加球员
        return Promise.resolve({
          ok: true,
          status: 201,
          json: async () => ({
            data: makePlayer(
              999,
              Number(new URL(String(input)).searchParams.get("x") ?? 1),
              "新球员",
              "DF",
              30,
            ),
          }),
        } as unknown as Response);
      }
      if (init?.method === "PUT") {
        const putStatus = opts.putStatus ?? 200;
        return Promise.resolve({
          ok: putStatus < 400,
          status: putStatus,
          json: async () =>
            putStatus < 400
              ? { data: { starters: opts.starters ?? [] } }
              : opts.putBody,
        } as unknown as Response);
      }
      const url = String(input);
      if (url.endsWith("/api/matches/1/lineup")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            data: {
              starters: opts.starters ?? [],
              matchStatus: opts.matchStatus ?? "scheduled",
            },
          }),
        } as unknown as Response);
      }
      if (url === "/api/teams/1") {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ data: teamDetail(1, homePlayers) }),
        } as unknown as Response);
      }
      if (url === "/api/teams/2") {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ data: teamDetail(2, awayPlayers) }),
        } as unknown as Response);
      }
      return Promise.resolve({
        ok: false,
        status: 404,
        json: async () => ({}),
      } as unknown as Response);
    },
  );
}

function putCalls() {
  return vi
    .mocked(globalThis.fetch)
    .mock.calls.filter(([, init]) => init?.method === "PUT");
}

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("LineupEditor 编辑首发（014 AC-06）", () => {
  test("勾选球员提交成功并回传 playerId 列表", async () => {
    mockFetchEditor();
    const onSaved = vi.fn();
    const onClose = vi.fn();
    render(
      <LineupEditor match={makeMatch()} onClose={onClose} onSaved={onSaved} />,
    );

    const homeBoxes = await screen.findAllByRole("checkbox", {
      name: /选择 主队球员/,
    });
    expect(homeBoxes.length).toBe(14);
    const awayBoxes = screen.getAllByRole("checkbox", {
      name: /选择 客队球员/,
    });
    expect(awayBoxes.length).toBe(11);

    await userEvent.click(homeBoxes[0]);
    await userEvent.click(awayBoxes[0]);
    await userEvent.click(screen.getByRole("button", { name: "保存首发" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(onClose).toHaveBeenCalledTimes(1);
    const calls = putCalls();
    expect(calls.length).toBe(1);
    expect(JSON.parse(String(calls[0][1]?.body))).toEqual({
      starterPlayerIds: [101, 201],
    });
  });

  test("每队最多 11 人，超出后剩余复选框禁用，取消后可再选", async () => {
    mockFetchEditor();
    render(
      <LineupEditor match={makeMatch()} onClose={vi.fn()} onSaved={vi.fn()} />,
    );

    const homeBoxes = await screen.findAllByRole("checkbox", {
      name: /选择 主队球员/,
    });
    for (let i = 0; i < 11; i++) {
      await userEvent.click(homeBoxes[i]);
    }
    const twelfth = screen.getByRole("checkbox", { name: "选择 主队球员12" });
    expect(twelfth).toBeDisabled();
    await userEvent.click(homeBoxes[0]);
    expect(twelfth).not.toBeDisabled();
  });

  test("409 MATCH_LINEUP_LOCKED 显示锁定提示且不关闭", async () => {
    mockFetchEditor({
      putStatus: 409,
      putBody: {
        error: {
          code: "MATCH_LINEUP_LOCKED",
          message: "比赛已开赛，首发已锁定",
        },
      },
    });
    const onSaved = vi.fn();
    const onClose = vi.fn();
    render(
      <LineupEditor match={makeMatch()} onClose={onClose} onSaved={onSaved} />,
    );

    const homeBoxes = await screen.findAllByRole("checkbox", {
      name: /选择 主队球员/,
    });
    await userEvent.click(homeBoxes[0]);
    await userEvent.click(screen.getByRole("button", { name: "保存首发" }));

    expect(
      await screen.findByText("比赛已开赛，首发已锁定"),
    ).toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(
      screen.getByRole("checkbox", { name: "选择 客队球员1" }),
    ).toBeDisabled();
  });

  test("400 校验错误展示服务端 message", async () => {
    mockFetchEditor({
      putStatus: 400,
      putBody: {
        error: { code: "PLAYER_NOT_IN_MATCH", message: "球员不属于该场比赛" },
      },
    });
    render(
      <LineupEditor match={makeMatch()} onClose={vi.fn()} onSaved={vi.fn()} />,
    );

    const homeBoxes = await screen.findAllByRole("checkbox", {
      name: /选择 主队球员/,
    });
    await userEvent.click(homeBoxes[0]);
    await userEvent.click(screen.getByRole("button", { name: "保存首发" }));

    expect(await screen.findByText("球员不属于该场比赛")).toBeInTheDocument();
  });

  test("已开赛的比赛加载即锁定并禁用表单", async () => {
    mockFetchEditor({ matchStatus: "in_progress" });
    render(
      <LineupEditor
        match={makeMatch("in_progress")}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );

    expect(
      await screen.findByText("比赛已开赛，首发已锁定"),
    ).toBeInTheDocument();
    const homeBoxes = await screen.findAllByRole("checkbox", {
      name: /选择 主队球员/,
    });
    expect(homeBoxes[0]).toBeDisabled();
    expect(screen.getByRole("button", { name: "保存首发" })).toBeDisabled();
  });

  test("已有首发加载时默认勾选", async () => {
    mockFetchEditor({ starters: [homePlayers[0], awayPlayers[0]] });
    render(
      <LineupEditor match={makeMatch()} onClose={vi.fn()} onSaved={vi.fn()} />,
    );

    const homeBoxes = await screen.findAllByRole("checkbox", {
      name: /选择 主队球员/,
    });
    expect(homeBoxes[0]).toBeChecked();
    expect(homeBoxes[1]).not.toBeChecked();
    expect(
      screen.getByRole("checkbox", { name: "选择 客队球员1" }),
    ).toBeChecked();
  });

  test("加载失败展示错误与重试", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({}),
    } as unknown as Response);
    render(
      <LineupEditor match={makeMatch()} onClose={vi.fn()} onSaved={vi.fn()} />,
    );

    expect(await screen.findByText("加载首发信息失败")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "重试" })).toBeInTheDocument();
  });
});

describe("LineupEditor 添加球员（017c）", () => {
  test("空队显示添加球员入口，提交后出现在名单并可勾选首发", async () => {
    mockFetchEditor();
    // 让两队球员为空（teamDetail 返回空）
    vi.spyOn(globalThis, "fetch").mockImplementation(
      (input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === "POST") {
          return Promise.resolve({
            ok: true,
            status: 201,
            json: async () => ({
              data: makePlayer(999, 1, "新球员", "DF", 30),
            }),
          } as unknown as Response);
        }
        const url = String(input);
        if (url.endsWith("/api/matches/1/lineup")) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({
              data: { starters: [], matchStatus: "scheduled" },
            }),
          } as unknown as Response);
        }
        if (url === "/api/teams/1" || url === "/api/teams/2") {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({
              data: teamDetail(url === "/api/teams/1" ? 1 : 2, []),
            }),
          } as unknown as Response);
        }
        return Promise.resolve({
          ok: false,
          status: 404,
          json: async () => ({}),
        } as unknown as Response);
      },
    );
    render(
      <LineupEditor match={makeMatch()} onClose={vi.fn()} onSaved={vi.fn()} />,
    );

    const addButtons = await screen.findAllByRole("button", {
      name: "+ 添加球员",
    });
    await userEvent.click(addButtons[0]);

    await userEvent.type(screen.getByLabelText("球员姓名"), "新球员");
    await userEvent.type(screen.getByLabelText("号码"), "30");
    await userEvent.click(screen.getByRole("button", { name: "添加球员" }));

    expect(
      await screen.findByRole("checkbox", { name: "选择 新球员" }),
    ).toBeInTheDocument();
    // POST 带比赛赛事 + 该队
    const postCall = vi
      .mocked(globalThis.fetch)
      .mock.calls.find(([, init]) => init?.method === "POST");
    expect(postCall?.[0]).toBe("/api/admin/players");
    expect(JSON.parse(String(postCall?.[1]?.body))).toEqual(
      expect.objectContaining({
        tournamentId: 1,
        teamId: 1,
        name: "新球员",
        number: 30,
        position: "MF",
        isStarter: false,
      }),
    );
  });

  test("姓名搜索本队球员：选中自动填号码/位置，提交带 playerId（复用）", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(
      (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/api/players?teamId=1&q=")) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({
              data: [
                {
                  playerId: 555,
                  tournamentId: 1,
                  tournamentName: "示例超级杯",
                  teamId: 1,
                  teamName: "红狼",
                  name: "梅西",
                  number: 10,
                  position: "FW",
                  isStarter: true,
                },
              ],
            }),
          } as unknown as Response);
        }
        if (init?.method === "POST") {
          return Promise.resolve({
            ok: true,
            status: 201,
            json: async () => ({
              data: makePlayer(555, 1, "梅西", "FW", 10),
            }),
          } as unknown as Response);
        }
        if (url.endsWith("/api/matches/1/lineup")) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({
              data: { starters: [], matchStatus: "scheduled" },
            }),
          } as unknown as Response);
        }
        if (url === "/api/teams/1" || url === "/api/teams/2") {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({
              data: teamDetail(url === "/api/teams/1" ? 1 : 2, []),
            }),
          } as unknown as Response);
        }
        return Promise.resolve({
          ok: false,
          status: 404,
          json: async () => ({}),
        } as unknown as Response);
      },
    );
    render(
      <LineupEditor match={makeMatch()} onClose={vi.fn()} onSaved={vi.fn()} />,
    );
    const addButtons = await screen.findAllByRole("button", {
      name: "+ 添加球员",
    });
    await userEvent.click(addButtons[0]);

    await userEvent.type(screen.getByLabelText("球员姓名"), "梅西");
    const option = await screen.findByRole("option", { name: /梅西/ });
    await userEvent.click(option);

    // 选中后自动填入号码与位置（可修改）
    const numberInput = screen.getByLabelText("号码") as HTMLInputElement;
    expect(numberInput.value).toBe("10");
    const positionSelect = screen.getByLabelText("位置") as HTMLSelectElement;
    expect(positionSelect.value).toBe("FW");
    // 可修改：改成 11 号 GK
    await userEvent.clear(numberInput);
    await userEvent.type(numberInput, "11");

    await userEvent.click(screen.getByRole("button", { name: "添加球员" }));

    const postCall = vi
      .mocked(globalThis.fetch)
      .mock.calls.find(([, init]) => init?.method === "POST");
    expect(JSON.parse(String(postCall?.[1]?.body))).toEqual(
      expect.objectContaining({
        tournamentId: 1,
        teamId: 1,
        name: "梅西",
        number: 11,
        playerId: 555,
      }),
    );
    expect(
      await screen.findByRole("checkbox", { name: "选择 梅西" }),
    ).toBeInTheDocument();
  });

  test("删除球员：行内确认后 DELETE cascade 并从名单移除", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(
      (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (init?.method === "DELETE") {
          return Promise.resolve({
            ok: true,
            status: 204,
            json: async () => ({}),
          } as unknown as Response);
        }
        if (url.endsWith("/api/matches/1/lineup")) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({
              data: { starters: [], matchStatus: "scheduled" },
            }),
          } as unknown as Response);
        }
        if (url === "/api/teams/1") {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({ data: teamDetail(1, homePlayers) }),
          } as unknown as Response);
        }
        if (url === "/api/teams/2") {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({ data: teamDetail(2, awayPlayers) }),
          } as unknown as Response);
        }
        return Promise.resolve({
          ok: false,
          status: 404,
          json: async () => ({}),
        } as unknown as Response);
      },
    );
    render(
      <LineupEditor match={makeMatch()} onClose={vi.fn()} onSaved={vi.fn()} />,
    );

    await screen.findByRole("checkbox", { name: "选择 主队球员1" });
    await userEvent.click(
      screen.getByRole("button", { name: "删除 主队球员1" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "确认" }));

    const delCall = vi
      .mocked(globalThis.fetch)
      .mock.calls.find(([, init]) => init?.method === "DELETE");
    expect(delCall?.[0]).toBe("/api/admin/players/101?cascade=1");
    expect(
      screen.queryByRole("checkbox", { name: "选择 主队球员1" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("checkbox", { name: "选择 主队球员2" }),
    ).toBeInTheDocument();
  });
});
