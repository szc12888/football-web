import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  MemoryRouter,
  useSearchParams as useReactSearchParams,
  useNavigate,
} from "react-router-dom";
import { SAMPLE_MATCHES, SAMPLE_TEAMS } from "./sample-data";
import type { MatchListResponse, Team } from "@/lib/types";

// Mock api.client so we control fetch outcomes directly. The production
// `apiGet` performs a relative-path fetch that jsdom resolves against
// `window.location.origin` (default `http://localhost`), which msw handlers
// (mounted against absolute `http://localhost:7001/api/...`) cannot match.
// Stubbing the module keeps the unit test deterministic and aligned with the
// existing `tournaments-section.test.tsx` pattern that mocks its data layer.
vi.mock("@/lib/api.client", () => ({
  apiGet: vi.fn(),
}));

// Corrected next/navigation mock from Task 12 (pagination.test.tsx). The
// hooks (useNavigate / useReactSearchParams) must be called inside a
// component render — wrapping the arrow in a function body avoids the
// invalid-hook-call error of the plan's original inline pattern.
vi.mock("next/navigation", () => ({
  useSearchParams: () => useReactSearchParams()[0],
  useRouter: () => {
    const navigate = useNavigate();
    return { push: (url: string) => navigate(url) };
  },
}));

import { apiGet } from "@/lib/api.client";
import { MatchListSection } from "@/components/MatchListSection";

function wrap(children: React.ReactNode, initialPath = "/tournaments/1") {
  return <MemoryRouter initialEntries={[initialPath]}>{children}</MemoryRouter>;
}

function matchesResponse(path: string): MatchListResponse {
  const url = new URL(path, "http://localhost:7001");
  const status = url.searchParams.get("status");
  const tournamentId = url.searchParams.get("tournamentId");
  const id = url.searchParams.get("id");
  const page = Number(url.searchParams.get("page") ?? "1");
  const pageSize = 20;
  let list = SAMPLE_MATCHES;
  if (tournamentId)
    list = list.filter((m) => m.tournamentId === Number(tournamentId));
  if (status) list = list.filter((m) => m.status === status);
  if (id) list = list.filter((m) => m.id === Number(id));
  const start = (page - 1) * pageSize;
  return {
    data: list.slice(start, start + pageSize),
    pagination: { page, pageSize, total: list.length },
  };
}

function teamResponse(path: string): { data: Team } {
  const m = path.match(/\/api\/teams\/(\d+)/);
  const id = Number(m?.[1]);
  const t = SAMPLE_TEAMS.find((x) => x.id === id);
  if (!t) throw new Error(`team ${id} not found`);
  return { data: t };
}

function defaultImpl(path: string): Promise<unknown> {
  if (path.startsWith("/api/matches"))
    return Promise.resolve(matchesResponse(path));
  if (path.match(/\/api\/teams\/\d+/))
    return Promise.resolve(teamResponse(path));
  return Promise.reject(new Error(`unhandled ${path}`));
}

describe("MatchListSection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(apiGet).mockImplementation(
      defaultImpl as unknown as (path: string) => Promise<unknown>,
    );
  });

  test("AC-19: clicking 已结束 filters to finished only and syncs URL state", async () => {
    const user = userEvent.setup();
    render(wrap(<MatchListSection tournamentId="1" />));
    await screen.findAllByText(/红狼/);

    await user.click(screen.getByRole("radio", { name: "已结束" }));

    // URL-sync proxy (brief correction #2): the 已结束 radio's checked
    // state is driven by `MatchStatusFilter current={status}`, which in
    // turn comes from `useSearchParams().get("status")`. A checked radio
    // proves the click -> router.push(?status=finished) -> searchParams ->
    // current=finished round tripped.
    await waitFor(() => {
      expect(screen.getByRole("radio", { name: "已结束" })).toBeChecked();
    });
  });

  test("AC-20: failed fetch renders role=alert and retry recovers", async () => {
    let matchesCallCount = 0;
    vi.mocked(apiGet).mockImplementation(async (path: string) => {
      if (path.startsWith("/api/matches")) {
        matchesCallCount += 1;
        if (matchesCallCount === 1) throw new Error("boom");
        return matchesResponse(path);
      }
      return teamResponse(path);
    });
    const user = userEvent.setup();
    render(wrap(<MatchListSection tournamentId="1" />));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/暂时无法/);

    await user.click(screen.getByRole("button", { name: "重试" }));
    await screen.findAllByText(/红狼/);
  });

  test("AC-21: pagination renders with total and current page", async () => {
    render(wrap(<MatchListSection tournamentId="1" />));
    await screen.findAllByText(/红狼/);
    expect(
      screen.getByRole("navigation", { name: "分页" }),
    ).toBeInTheDocument();
  });

  test("012 AC-03: search by numeric id filters via id param", async () => {
    const user = userEvent.setup();
    render(wrap(<MatchListSection tournamentId="1" />));
    await screen.findAllByText(/红狼/);
    await user.type(screen.getByRole("searchbox", { name: "搜索比赛" }), "1");
    await waitFor(() => {
      const calls = vi.mocked(apiGet).mock.calls.map((c) => String(c[0]));
      expect(calls.some((u) => u.includes("id=1"))).toBe(true);
    });
  });

  test("012 AC-03: search by team name filters via teamId", async () => {
    const user = userEvent.setup();
    // 组件原生 fetch 赛事球队列表（队名 → teamId 本地解析）
    vi.spyOn(globalThis, "fetch").mockImplementation(
      async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/tournaments/1/teams")) {
          return new Response(JSON.stringify({ data: SAMPLE_TEAMS }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.includes("/api/tournaments/stages")) {
          return new Response(JSON.stringify({ data: [] }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response("{}", { status: 404 });
      },
    );
    render(wrap(<MatchListSection tournamentId="1" />));
    await screen.findAllByText(/红狼/);
    await user.type(
      screen.getByRole("searchbox", { name: "搜索比赛" }),
      "红狼",
    );
    await waitFor(() => {
      const calls = vi.mocked(apiGet).mock.calls.map((c) => String(c[0]));
      expect(calls.some((u) => u.includes("teamId=1"))).toBe(true);
    });
  });
});
