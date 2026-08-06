import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/lib/api.server", () => ({
  apiGet: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  notFound: vi.fn(),
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock("@/components/FavoriteButton", () => ({
  FavoriteButton: () => null,
}));
vi.mock("@/components/MatchListSection", () => ({
  MatchListSection: () => <div>比赛列表</div>,
}));
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
  }: {
    href: string;
    children: React.ReactNode;
  }) => <a href={href}>{children}</a>,
}));

import { apiGet } from "@/lib/api.server";
import { notFound } from "next/navigation";
import { ApiError } from "@/lib/api-error";

const detail = {
  id: 1,
  name: "红狼",
  shortName: "RED",
  logoUrl: null,
  createdAt: "2026-07-01T00:00:00Z",
  tournaments: [
    {
      id: 1,
      name: "示例超级杯",
      year: "2026",
      country: "CN",
      createdAt: "2026-07-01T00:00:00Z",
    },
  ],
  players: [
    {
      tournamentId: 1,
      tournamentName: "示例超级杯",
      players: [
        {
          id: 1,
          tournamentId: 1,
          teamId: 1,
          name: "阿力",
          position: "GK",
          number: 1,
          isStarter: true,
          createdAt: "",
        },
        {
          id: 2,
          tournamentId: 1,
          teamId: 1,
          name: "赵盾",
          position: "DF",
          number: 2,
          isStarter: false,
          createdAt: "",
        },
      ],
    },
    {
      tournamentId: 2,
      tournamentName: "2026 世界杯",
      players: [
        {
          id: 3,
          tournamentId: 2,
          teamId: 1,
          name: "孙策",
          position: "FW",
          number: 9,
          isStarter: true,
          createdAt: "",
        },
      ],
    },
  ],
};

describe("teams/[id] page", () => {
  test("AC-21: SSR renders name/shortName + match section", async () => {
    vi.mocked(apiGet).mockResolvedValueOnce({ data: detail });
    const Page = (await import("@/app/teams/[id]/page")).default;
    const { container } = render(
      await Page({ params: Promise.resolve({ id: "1" }) }),
    );
    expect(container.textContent).toContain("红狼");
    expect(container.textContent).toContain("RED");
  });

  test("AC-F1: shows player list grouped by tournament (AC-10)", async () => {
    vi.mocked(apiGet).mockResolvedValueOnce({ data: detail });
    const Page = (await import("@/app/teams/[id]/page")).default;
    render(await Page({ params: Promise.resolve({ id: "1" }) }));
    expect(screen.getByText("球员名单")).toBeInTheDocument();
    // 组标题「赛事名 · N 人」
    expect(screen.getByText("示例超级杯 · 2 人")).toBeInTheDocument();
    expect(screen.getByText("2026 世界杯 · 1 人")).toBeInTheDocument();
    expect(screen.getByText("阿力")).toBeInTheDocument();
    expect(screen.getByText("赵盾")).toBeInTheDocument();
    expect(screen.getByText("孙策")).toBeInTheDocument();
    expect(screen.getByText("共 3 人")).toBeInTheDocument();
  });

  test("AC-10: 两个赛事组各显各自球员，无首发/替补分组", async () => {
    vi.mocked(apiGet).mockResolvedValueOnce({ data: detail });
    const Page = (await import("@/app/teams/[id]/page")).default;
    render(await Page({ params: Promise.resolve({ id: "1" }) }));
    // 赛事组标题成对出现
    expect(screen.getByText("示例超级杯 · 2 人")).toBeInTheDocument();
    expect(screen.getByText("2026 世界杯 · 1 人")).toBeInTheDocument();
    // 无首发/替补分组徽章与折叠标题
    expect(screen.queryByText(/首发/)).not.toBeInTheDocument();
    expect(screen.queryByText(/替补/)).not.toBeInTheDocument();
  });

  test("AC-10: 无球员的赛事组不显示", async () => {
    vi.mocked(apiGet).mockResolvedValueOnce({
      data: {
        ...detail,
        players: [
          ...detail.players,
          { tournamentId: 3, tournamentName: "空赛事", players: [] },
        ],
      },
    });
    const Page = (await import("@/app/teams/[id]/page")).default;
    render(await Page({ params: Promise.resolve({ id: "1" }) }));
    expect(screen.queryByText("空赛事")).not.toBeInTheDocument();
    expect(screen.getByText("示例超级杯 · 2 人")).toBeInTheDocument();
  });

  test("AC-10: 组内球员徽章显示号码与位置缩写", async () => {
    vi.mocked(apiGet).mockResolvedValueOnce({ data: detail });
    const Page = (await import("@/app/teams/[id]/page")).default;
    const { container } = render(
      await Page({ params: Promise.resolve({ id: "1" }) }),
    );
    // 位置缩写 GK/DF/FW 出现（组内不设分组标题，徽章带缩写）
    expect(container.textContent).toContain("GK");
    expect(container.textContent).toContain("DF");
    expect(container.textContent).toContain("FW");
    expect(container.textContent).toContain("9");
  });

  test("019a: 球员徽章链接到 /players/{id}", async () => {
    vi.mocked(apiGet).mockResolvedValueOnce({ data: detail });
    const Page = (await import("@/app/teams/[id]/page")).default;
    render(await Page({ params: Promise.resolve({ id: "1" }) }));
    expect(screen.getByRole("link", { name: /阿力/ })).toHaveAttribute(
      "href",
      "/players/1",
    );
    expect(screen.getByRole("link", { name: /赵盾/ })).toHaveAttribute(
      "href",
      "/players/2",
    );
    expect(screen.getByRole("link", { name: /孙策/ })).toHaveAttribute(
      "href",
      "/players/3",
    );
  });

  test("AC-F2: shows tournament chips linking to tournament page", async () => {
    vi.mocked(apiGet).mockResolvedValueOnce({ data: detail });
    const Page = (await import("@/app/teams/[id]/page")).default;
    render(await Page({ params: Promise.resolve({ id: "1" }) }));
    expect(screen.getByRole("link", { name: /示例超级杯/ })).toHaveAttribute(
      "href",
      "/tournaments/1",
    );
  });

  test("AC-F1: empty players shows placeholder", async () => {
    vi.mocked(apiGet).mockResolvedValueOnce({
      data: { ...detail, players: [] },
    });
    const Page = (await import("@/app/teams/[id]/page")).default;
    render(await Page({ params: Promise.resolve({ id: "6" }) }));
    expect(screen.getByText("暂无球员数据")).toBeInTheDocument();
  });

  test("BOUNDARY: missing players/tournaments fields degrades gracefully", async () => {
    const { players: _p, tournaments: _t, ...legacy } = detail;
    vi.mocked(apiGet).mockResolvedValueOnce({
      data: legacy as typeof detail,
    });
    const Page = (await import("@/app/teams/[id]/page")).default;
    const { container } = render(
      await Page({ params: Promise.resolve({ id: "1" }) }),
    );
    expect(container.textContent).toContain("红狼");
    expect(screen.getByText("暂无球员数据")).toBeInTheDocument();
    expect(screen.queryByText("示例超级杯 · 2026")).not.toBeInTheDocument();
  });

  test("BOUNDARY: missing name field does not crash", async () => {
    const { name: _n, ...noName } = detail;
    vi.mocked(apiGet).mockResolvedValueOnce({
      data: noName as typeof detail,
    });
    const Page = (await import("@/app/teams/[id]/page")).default;
    const { container } = render(
      await Page({ params: Promise.resolve({ id: "1" }) }),
    );
    expect(container.textContent).not.toContain("undefined");
  });

  test("AC-23: 404 response triggers notFound", async () => {
    vi.mocked(apiGet).mockRejectedValueOnce(
      new ApiError(404, "TEAM_NOT_FOUND", "球队不存在"),
    );
    const Page = (await import("@/app/teams/[id]/page")).default;
    await expect(
      Page({ params: Promise.resolve({ id: "999" }) }),
    ).rejects.toThrow();
    expect(notFound).toHaveBeenCalled();
  });
});
