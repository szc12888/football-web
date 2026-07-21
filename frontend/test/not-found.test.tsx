import { describe, test, expect } from "vitest";
import { render, screen } from "@testing-library/react";

describe("not-found pages", () => {
  test("AC-23: tournament not-found shows 赛事不存在 + return link", async () => {
    const { default: NF } = await import("@/app/tournaments/[id]/not-found");
    render(<NF />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "赛事不存在",
    );
    expect(screen.getByRole("link", { name: "返回首页" })).toHaveAttribute(
      "href",
      "/",
    );
  });

  test("AC-23: team not-found shows 球队不存在", async () => {
    const { default: NF } = await import("@/app/teams/[id]/not-found");
    render(<NF />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "球队不存在",
    );
  });

  test("AC-23: match not-found shows 比赛不存在", async () => {
    const { default: NF } = await import("@/app/matches/[id]/not-found");
    render(<NF />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "比赛不存在",
    );
  });
});
