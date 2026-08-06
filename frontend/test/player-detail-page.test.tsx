import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/lib/api.server", () => ({
  apiGet: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  notFound: vi.fn(),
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
  name: "梅西",
  photoUrl: null,
  summary: [
    {
      tournamentId: 2,
      tournamentName: "2026 世界杯",
      teamId: 5,
      teamName: "阿根廷",
      number: 10,
      position: "FW",
      isStarter: true,
    },
    {
      tournamentId: 1,
      tournamentName: "示例超级杯",
      teamId: 1,
      teamName: "红狼",
      number: 10,
      position: "FW",
      isStarter: false,
    },
  ],
};

describe("players/[id] page", () => {
  test("AC-04: 渲染姓名 + 完整履历（赛事/队伍链接 + 号码 + 位置 + 首发徽章）", async () => {
    vi.mocked(apiGet).mockResolvedValueOnce({ data: detail });
    const Page = (await import("@/app/players/[id]/page")).default;
    const { container } = render(
      await Page({ params: Promise.resolve({ id: "1" }) }),
    );
    expect(container.textContent).toContain("梅西");
    expect(screen.getByRole("link", { name: "2026 世界杯" })).toHaveAttribute(
      "href",
      "/tournaments/2",
    );
    expect(screen.getByRole("link", { name: "阿根廷" })).toHaveAttribute(
      "href",
      "/teams/5",
    );
    expect(screen.getByRole("link", { name: "示例超级杯" })).toHaveAttribute(
      "href",
      "/tournaments/1",
    );
    expect(screen.getByRole("link", { name: "红狼" })).toHaveAttribute(
      "href",
      "/teams/1",
    );
    // #号码 + 位置
    expect(container.textContent).toContain("#10");
    expect(container.textContent).toContain("FW");
    // 仅首发条目有「首发」徽章
    expect(screen.getAllByText("首发").length).toBe(1);
  });

  test("AC-04: 无照片渲染首字母头像", async () => {
    vi.mocked(apiGet).mockResolvedValueOnce({ data: detail });
    const Page = (await import("@/app/players/[id]/page")).default;
    render(await Page({ params: Promise.resolve({ id: "1" }) }));
    expect(screen.getByText("梅")).toBeInTheDocument();
  });

  test("AC-04: 空履历显示暂无参赛记录", async () => {
    vi.mocked(apiGet).mockResolvedValueOnce({
      data: { ...detail, summary: [] },
    });
    const Page = (await import("@/app/players/[id]/page")).default;
    render(await Page({ params: Promise.resolve({ id: "1" }) }));
    expect(screen.getByText("暂无参赛记录")).toBeInTheDocument();
    expect(screen.queryByText("2026 世界杯")).not.toBeInTheDocument();
  });

  test("AC-04: 404 响应触发 notFound", async () => {
    vi.mocked(apiGet).mockRejectedValueOnce(
      new ApiError(404, "PLAYER_NOT_FOUND", "球员不存在"),
    );
    const Page = (await import("@/app/players/[id]/page")).default;
    await expect(
      Page({ params: Promise.resolve({ id: "999" }) }),
    ).rejects.toThrow();
    expect(notFound).toHaveBeenCalled();
  });
});
