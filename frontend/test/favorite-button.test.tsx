import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FavoriteButton } from "@/components/FavoriteButton";
import * as client from "@/lib/api.client";

vi.mock("@/lib/auth-context", () => ({ useUser: vi.fn() }));
vi.mock("@/lib/api.client", () => ({
  apiGet: vi.fn(),
  apiPut: vi.fn(),
  apiDelete: vi.fn(),
}));

const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

import { useUser as mockedUseUserHook } from "@/lib/auth-context";
const mockedUseUser = vi.mocked(mockedUseUserHook);
const mockedApiPut = vi.mocked(client.apiPut);
const mockedApiDelete = vi.mocked(client.apiDelete);

const loggedIn = {
  user: {
    id: 1,
    username: "alice",
    role: "user" as const,
    nickname: "爱丽丝",
    isActive: true,
    createdAt: "",
    updatedAt: "",
  },
  loading: false,
  refetch: vi.fn(),
};

function mockMountQuery(isFavorite: boolean) {
  vi.spyOn(globalThis, "fetch").mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ data: { isFavorite } }),
  } as unknown as Response);
}

beforeEach(() => {
  vi.resetAllMocks();
  mockPush.mockClear();
});

describe("AC-F1: FavoriteButton 未登录", () => {
  test("未登录显示收藏，点击跳转 /login", async () => {
    mockedUseUser.mockReturnValue({
      user: null,
      loading: false,
      refetch: vi.fn(),
    });
    mockMountQuery(false);
    render(<FavoriteButton type="match" targetId={1} />);
    const btn = await screen.findByRole("button", { name: /收藏/ });
    expect(btn).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(btn);
    expect(mockPush).toHaveBeenCalledWith("/login");
  });
});

describe("AC-F2: 已登录收藏/取消", () => {
  test("点击收藏 → 乐观更新为已收藏 + 调用 PUT", async () => {
    mockedUseUser.mockReturnValue(loggedIn);
    mockMountQuery(false);
    mockedApiPut.mockResolvedValue({
      data: {
        id: 1,
        userId: 1,
        targetType: "match",
        targetId: 1,
        createdAt: "",
        match: {
          id: 1,
          tournamentId: 1,
          homeTeamId: 1,
          awayTeamId: 2,
          kickoffAt: "",
          status: "scheduled",
          homeScore: null,
          awayScore: null,
          stage: null,
          round: null,
          createdAt: "",
        },
      },
    });
    render(<FavoriteButton type="match" targetId={1} />);
    const btn = await screen.findByRole("button", { name: /收藏/ });
    await userEvent.click(btn);
    await waitFor(() => expect(btn).toHaveAttribute("aria-pressed", "true"));
    expect(mockedApiPut).toHaveBeenCalledWith("/api/me/favorites/match/1");
  });

  test("已收藏点击 → 调用 DELETE", async () => {
    mockedUseUser.mockReturnValue(loggedIn);
    mockMountQuery(true);
    mockedApiDelete.mockResolvedValue(undefined);
    render(<FavoriteButton type="team" targetId={5} />);
    const btn = await screen.findByRole("button", { name: /已收藏/ });
    await userEvent.click(btn);
    expect(mockedApiDelete).toHaveBeenCalledWith("/api/me/favorites/team/5");
    await waitFor(() => expect(btn).toHaveAttribute("aria-pressed", "false"));
  });

  test("PUT 失败 → 回滚 + 显示错误", async () => {
    mockedUseUser.mockReturnValue(loggedIn);
    mockMountQuery(false);
    mockedApiPut.mockRejectedValue(new Error("network"));
    render(<FavoriteButton type="match" targetId={1} />);
    const btn = await screen.findByRole("button", { name: /收藏/ });
    await userEvent.click(btn);
    await waitFor(() => expect(btn).toHaveAttribute("aria-pressed", "false"));
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  test("isFavorite 404 视为未收藏（不崩）", async () => {
    mockedUseUser.mockReturnValue(loggedIn);
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({}),
    } as unknown as Response);
    render(<FavoriteButton type="match" targetId={99999} />);
    expect(
      await screen.findByRole("button", { name: /收藏/ }),
    ).toBeInTheDocument();
  });
});
