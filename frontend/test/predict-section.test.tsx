import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PredictSection } from "@/components/PredictSection";

vi.mock("@/lib/auth-context", () => ({ useUser: vi.fn() }));
const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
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

import { useUser } from "@/lib/auth-context";
const mockedUseUser = vi.mocked(useUser);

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

function mockFetch(
  mountBody: unknown,
  submitImpl?: (
    input: RequestInfo | URL,
    init?: RequestInit,
  ) => Promise<Response>,
) {
  vi.spyOn(globalThis, "fetch").mockImplementation(
    (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "PUT") {
        if (submitImpl) return submitImpl(input, init);
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            data: {
              id: 1,
              userId: 1,
              matchId: 1,
              homeScore: 2,
              awayScore: 1,
              createdAt: "",
              updatedAt: "",
            },
          }),
        } as unknown as Response);
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({ data: mountBody }),
      } as unknown as Response);
    },
  );
}

const scheduled = {
  prediction: null,
  matchStatus: "scheduled",
  result: null,
  directionHit: null,
};
const scheduledWithPred = {
  prediction: {
    id: 1,
    userId: 1,
    matchId: 1,
    homeScore: 2,
    awayScore: 1,
    createdAt: "",
    updatedAt: "",
  },
  matchStatus: "scheduled",
  result: null,
  directionHit: null,
};
const locked = {
  prediction: {
    id: 1,
    userId: 1,
    matchId: 1,
    homeScore: 1,
    awayScore: 0,
    createdAt: "",
    updatedAt: "",
  },
  matchStatus: "in_progress",
  result: "pending",
  directionHit: null,
};
const finishedHit = {
  prediction: {
    id: 1,
    userId: 1,
    matchId: 1,
    homeScore: 2,
    awayScore: 1,
    createdAt: "",
    updatedAt: "",
  },
  matchStatus: "finished",
  result: "hit",
  directionHit: true,
};
const finishedMiss = {
  prediction: {
    id: 1,
    userId: 1,
    matchId: 1,
    homeScore: 0,
    awayScore: 0,
    createdAt: "",
    updatedAt: "",
  },
  matchStatus: "finished",
  result: "miss",
  directionHit: true,
};

beforeEach(() => {
  vi.resetAllMocks();
  mockPush.mockClear();
  mockedUseUser.mockReturnValue(loggedIn);
});

describe("PredictSection", () => {
  test("AC-F1: not logged in shows login prompt linking to /login", async () => {
    mockedUseUser.mockReturnValue({
      user: null,
      loading: false,
      refetch: vi.fn(),
    });
    mockFetch(scheduled);
    render(
      <PredictSection
        matchId={1}
        actualHomeScore={null}
        actualAwayScore={null}
        homeTeamName={"红狼"}
        awayTeamName={"蓝鹰"}
      />,
    );
    expect(await screen.findByText(/登录后参与比分预测/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /登录/ })).toHaveAttribute(
      "href",
      "/login",
    );
  });

  test("AC-F2: scheduled shows form, submit disables button and sends body", async () => {
    mockedUseUser.mockReturnValue(loggedIn);
    let putBody: string | undefined;
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === "PUT") {
          putBody = init.body as string | undefined;
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({
              data: {
                id: 1,
                userId: 1,
                matchId: 1,
                homeScore: 2,
                awayScore: 1,
                createdAt: "",
                updatedAt: "",
              },
            }),
          } as unknown as Response);
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ data: scheduled }),
        } as unknown as Response);
      });
    render(
      <PredictSection
        matchId={1}
        actualHomeScore={null}
        actualAwayScore={null}
        homeTeamName={"红狼"}
        awayTeamName={"蓝鹰"}
      />,
    );
    const home = await screen.findByLabelText(/红狼比分/);
    const away = screen.getByLabelText(/蓝鹰比分/);
    await userEvent.type(home, "2");
    await userEvent.type(away, "1");
    const btn = screen.getByRole("button", { name: /提交预测/ });
    await userEvent.click(btn);
    await waitFor(() => expect(btn).toBeDisabled());
    expect(btn.textContent).toContain("已预测");
    expect(JSON.parse(putBody ?? "{}")).toEqual({ homeScore: 2, awayScore: 1 });
  });

  test("AC-F6: scheduled form shows anti-gambling disclaimer", async () => {
    mockedUseUser.mockReturnValue(loggedIn);
    mockFetch(scheduled);
    render(
      <PredictSection
        matchId={1}
        actualHomeScore={null}
        actualAwayScore={null}
        homeTeamName={"红狼"}
        awayTeamName={"蓝鹰"}
      />,
    );
    await screen.findByLabelText(/红狼比分/);
    expect(
      screen.getByText(/不涉及任何真实博彩与资金交易/),
    ).toBeInTheDocument();
    expect(screen.getByText(/含加时的最终比分/)).toBeInTheDocument();
  });

  test("AC-F3: 409 PREDICTION_LOCKED switches to locked state", async () => {
    mockedUseUser.mockReturnValue(loggedIn);
    vi.spyOn(globalThis, "fetch").mockImplementation(
      (input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === "PUT") {
          return Promise.resolve({
            ok: false,
            status: 409,
            json: async () => ({
              error: {
                code: "PREDICTION_LOCKED",
                message: "比赛已开始，预测已锁定",
              },
            }),
          } as unknown as Response);
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ data: scheduled }),
        } as unknown as Response);
      },
    );
    render(
      <PredictSection
        matchId={1}
        actualHomeScore={null}
        actualAwayScore={null}
        homeTeamName={"红狼"}
        awayTeamName={"蓝鹰"}
      />,
    );
    const home = await screen.findByLabelText(/红狼比分/);
    await userEvent.type(home, "2");
    await userEvent.type(screen.getByLabelText(/蓝鹰比分/), "1");
    await userEvent.click(screen.getByRole("button", { name: /提交预测/ }));
    expect(
      await screen.findByText(/比赛进行中，预测已锁定/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /提交预测/ }),
    ).not.toBeInTheDocument();
  });

  test("AC-F2: existing prediction prefills and shows 已预测 state", async () => {
    mockedUseUser.mockReturnValue(loggedIn);
    mockFetch(scheduledWithPred);
    render(
      <PredictSection
        matchId={1}
        actualHomeScore={null}
        actualAwayScore={null}
        homeTeamName={"红狼"}
        awayTeamName={"蓝鹰"}
      />,
    );
    const home = await screen.findByLabelText(/红狼比分/);
    expect(home).toHaveValue(2);
    expect(screen.getByLabelText(/蓝鹰比分/)).toHaveValue(1);
    expect(screen.getByRole("button", { name: /已预测/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /修改/ })).toBeInTheDocument();
  });

  test("AC-F3: locked match shows locked message not form", async () => {
    mockedUseUser.mockReturnValue(loggedIn);
    mockFetch(locked);
    render(
      <PredictSection
        matchId={1}
        actualHomeScore={null}
        actualAwayScore={null}
        homeTeamName={"红狼"}
        awayTeamName={"蓝鹰"}
      />,
    );
    expect(
      await screen.findByText(/比赛进行中，预测已锁定/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /提交预测/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("1 : 0")).toBeInTheDocument();
  });

  test("AC-F4: finished hit shows 命中 badge", async () => {
    mockedUseUser.mockReturnValue(loggedIn);
    mockFetch(finishedHit);
    render(
      <PredictSection
        matchId={1}
        actualHomeScore={null}
        actualAwayScore={null}
        homeTeamName={"红狼"}
        awayTeamName={"蓝鹰"}
      />,
    );
    expect(await screen.findByText("命中")).toBeInTheDocument();
  });

  test("AC-F4: finished miss shows 未中 and 方向猜对", async () => {
    mockedUseUser.mockReturnValue(loggedIn);
    mockFetch(finishedMiss);
    render(
      <PredictSection
        matchId={1}
        actualHomeScore={null}
        actualAwayScore={null}
        homeTeamName={"红狼"}
        awayTeamName={"蓝鹰"}
      />,
    );
    expect(await screen.findByText("未中")).toBeInTheDocument();
    expect(screen.getByText(/方向猜对/)).toBeInTheDocument();
  });

  test("network error restores button and shows alert", async () => {
    mockedUseUser.mockReturnValue(loggedIn);
    mockFetch(scheduled, () =>
      Promise.resolve({
        ok: false,
        status: 500,
        json: async () => ({}),
      } as unknown as Response),
    );
    render(
      <PredictSection
        matchId={1}
        actualHomeScore={null}
        actualAwayScore={null}
        homeTeamName={"红狼"}
        awayTeamName={"蓝鹰"}
      />,
    );
    const home = await screen.findByLabelText(/红狼比分/);
    await userEvent.type(home, "2");
    await userEvent.type(screen.getByLabelText(/蓝鹰比分/), "1");
    const btn = screen.getByRole("button", { name: /提交预测/ });
    await userEvent.click(btn);
    await waitFor(() => expect(btn).not.toBeDisabled());
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });
});
