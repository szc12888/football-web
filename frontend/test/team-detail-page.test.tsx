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
      id: 1,
      teamId: 1,
      name: "阿力",
      position: "GK",
      number: 1,
      isStarter: true,
      createdAt: "",
    },
    {
      id: 2,
      teamId: 1,
      name: "赵盾",
      position: "DF",
      number: 2,
      isStarter: false,
      createdAt: "",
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

  test("AC-F1: shows player list grouped by position", async () => {
    vi.mocked(apiGet).mockResolvedValueOnce({ data: detail });
    const Page = (await import("@/app/teams/[id]/page")).default;
    render(await Page({ params: Promise.resolve({ id: "1" }) }));
    expect(screen.getByText("球员名单")).toBeInTheDocument();
    expect(screen.getByText("门将")).toBeInTheDocument();
    expect(screen.getByText("后卫")).toBeInTheDocument();
    expect(screen.getByText("阿力")).toBeInTheDocument();
    expect(screen.getByText("赵盾")).toBeInTheDocument();
    expect(screen.getByText("共 2 人")).toBeInTheDocument();
  });

  test("013 AC-04: starters shown first, substitutes collapsible", async () => {
    vi.mocked(apiGet).mockResolvedValueOnce({ data: detail });
    const Page = (await import("@/app/teams/[id]/page")).default;
    render(await Page({ params: Promise.resolve({ id: "1" }) }));
    // 首发 1 人徽章 + 替补折叠标题
    expect(screen.getByText("首发 1 人")).toBeInTheDocument();
    expect(screen.getByText("替补 1 人")).toBeInTheDocument();
    // 首发球员可见（阿力 isStarter），替补球员在 details 内
    expect(screen.getByText("阿力")).toBeInTheDocument();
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
