import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/lib/auth-context", () => ({ useUser: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({ id: "1" }),
}));
vi.mock("@/lib/api.client", () => ({
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiPatch: vi.fn(),
  apiPut: vi.fn(),
}));

import { apiGet } from "@/lib/api.client";
import { useUser } from "@/lib/auth-context";
import AdminTournamentMatchesPage from "@/app/admin/matches/[id]/page";

const mockedUseUser = vi.mocked(useUser);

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

const matchRow = {
  id: 1,
  tournamentId: 1,
  homeTeamId: 1,
  awayTeamId: 2,
  kickoffAt: "2026-08-10T10:00:00Z",
  status: "scheduled",
  homeScore: null,
  awayScore: null,
  penaltyWinnerTeamId: null,
  penaltyHomeScore: null,
  penaltyAwayScore: null,
  stage: "Group A",
  round: "1",
  createdAt: "",
};

const player = (id: number, teamId: number, name: string) => ({
  id,
  tournamentId: 1,
  teamId,
  name,
  position: "MF" as const,
  number: id % 100,
  isStarter: true,
  createdAt: "",
});

function mockFetchAdmin() {
  vi.spyOn(globalThis, "fetch").mockImplementation(
    (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("/api/matches?")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            data: [matchRow],
            pagination: { page: 1, pageSize: 20, total: 1 },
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
      if (url.startsWith("/api/tournaments/1/teams")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            data: {
              list: [
                {
                  id: 1,
                  name: "红狼",
                  shortName: "RED",
                  logoUrl: null,
                  createdAt: "",
                },
              ],
              pagination: { total: 1 },
            },
          }),
        } as unknown as Response);
      }
      if (url === "/api/tournaments/1") {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            data: {
              id: 1,
              name: "示例超级杯",
              year: "2026",
              country: "CN",
              createdAt: "",
            },
          }),
        } as unknown as Response);
      }
      if (url === "/api/teams/1") {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            data: {
              id: 1,
              name: "红狼",
              shortName: "RED",
              logoUrl: null,
              createdAt: "",
              tournaments: [],
              players: [
                {
                  tournamentId: 1,
                  tournamentName: "示例超级杯",
                  players: [player(101, 1, "主队球员1")],
                },
              ],
            },
          }),
        } as unknown as Response);
      }
      if (url === "/api/teams/2") {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            data: {
              id: 2,
              name: "蓝鹰",
              shortName: "BLU",
              logoUrl: null,
              createdAt: "",
              tournaments: [],
              players: [
                {
                  tournamentId: 1,
                  tournamentName: "示例超级杯",
                  players: [player(201, 2, "客队球员1")],
                },
              ],
            },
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
}

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("admin/matches/[id] 编辑首发入口（014/017b AC-10）", () => {
  test("比赛行显示编辑首发按钮，点击打开编辑器且不触发比分弹窗", async () => {
    mockedUseUser.mockReturnValue(adminUser);
    mockFetchAdmin();
    render(<AdminTournamentMatchesPage />);

    const btn = await screen.findByRole("button", { name: /编辑比赛/ });
    await userEvent.click(btn);

    expect(
      await screen.findByRole("heading", { name: "编辑首发" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "保存结果" }),
    ).not.toBeInTheDocument();
    expect(
      await screen.findByRole("checkbox", { name: "选择 主队球员1" }),
    ).toBeInTheDocument();
  });
});

describe("admin/matches/[id] 分页（020 AC-05）", () => {
  test("渲染 Pagination，点击第 2 页重新请求 page=2", async () => {
    mockedUseUser.mockReturnValue(adminUser);
    const calls: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(
      (input: RequestInfo | URL) => {
        const url = String(input);
        calls.push(url);
        if (url.startsWith("/api/matches?")) {
          const query = new URL(url, "http://x").searchParams;
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({
              data: [matchRow],
              pagination: {
                page: Number(query.get("page") ?? "1"),
                pageSize: 20,
                total: 25,
              },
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
    render(<AdminTournamentMatchesPage />);
    await screen.findByRole("button", { name: /编辑比赛/ });
    await userEvent.click(
      await screen.findByRole("button", { name: "第 2 页" }),
    );
    await waitFor(() =>
      expect(calls.some((c) => c.includes("page=2"))).toBe(true),
    );
  });
});

describe("admin/matches/[id] 新建比赛入口（017/017b AC-10）", () => {
  test("点击新建比赛按钮打开创建弹窗，且赛事固定为该赛事", async () => {
    mockedUseUser.mockReturnValue(adminUser);
    mockFetchAdmin();
    vi.mocked(apiGet).mockResolvedValue({
      data: [
        {
          id: 1,
          name: "示例超级杯",
          year: "2026",
          country: "CN",
          createdAt: "",
        },
      ],
    } as never);
    render(<AdminTournamentMatchesPage />);

    await screen.findByRole("button", { name: /编辑比赛/ });
    await userEvent.click(screen.getByRole("button", { name: "新建比赛" }));

    expect(
      await screen.findByRole("heading", { name: "新建比赛" }),
    ).toBeInTheDocument();
    const tournamentSelect = screen.getByLabelText("赛事") as HTMLSelectElement;
    await userEvent.selectOptions(tournamentSelect, "1");
    expect(tournamentSelect).toBeDisabled();
  });
});
