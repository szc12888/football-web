import { describe, test, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CommentSection } from "@/components/CommentSection";

vi.mock("@/lib/auth-context", () => ({ useUser: vi.fn() }));
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
  }: {
    href: string;
    children: React.ReactNode;
  }) => <a href={href}>{children}</a>,
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn() }),
}));

import { useUser } from "@/lib/auth-context";
const mockedUseUser = vi.mocked(useUser);

const loggedIn = {
  user: {
    id: 2,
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

const guestUser = { user: null, loading: false, refetch: vi.fn() };

const comment = (
  over: Partial<{
    id: number;
    content: string | null;
    isDeleted: boolean;
    authorId: number;
    nickname: string;
  }> = {},
) => ({
  id: over.id ?? 1,
  matchId: 1,
  content: over.content ?? "这场踢得漂亮",
  isDeleted: over.isDeleted ?? false,
  createdAt: "2026-08-05T10:00:00.000Z",
  author: { id: over.authorId ?? 2, nickname: over.nickname ?? "爱丽丝" },
});

function mockFetchList(
  items: unknown[],
  total = items.length,
  page = 1,
  pageSize = 10,
) {
  vi.spyOn(globalThis, "fetch").mockImplementation(
    (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "DELETE") {
        return Promise.resolve({
          ok: true,
          status: 204,
        } as unknown as Response);
      }
      if (init?.method === "POST") {
        return Promise.resolve({
          ok: true,
          status: 201,
          json: async () => ({
            data: comment({ content: "新评论" }),
          }),
        } as unknown as Response);
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({
          data: items,
          pagination: { page, pageSize, total },
        }),
      } as unknown as Response);
    },
  );
}

// 记录每次请求的 URL 与 method，并按 page 参数返回对应页数据
function mockFetchByPage(
  listForPage: (page: number) => { items: unknown[]; total: number },
) {
  const calls: Array<{ url: string; method?: string }> = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(
    (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, method: init?.method });
      if (init?.method === "DELETE") {
        return Promise.resolve({
          ok: true,
          status: 204,
        } as unknown as Response);
      }
      if (init?.method === "POST") {
        return Promise.resolve({
          ok: true,
          status: 201,
          json: async () => ({ data: comment({ content: "新评论" }) }),
        } as unknown as Response);
      }
      const match = url.match(/[?&]page=(\d+)/);
      const page = match ? Number(match[1]) : 1;
      const { items, total } = listForPage(page);
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({
          data: items,
          pagination: { page, pageSize: 10, total },
        }),
      } as unknown as Response);
    },
  );
  return calls;
}

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("CommentSection", () => {
  test("AC-F1: loading state shows skeleton", () => {
    mockedUseUser.mockReturnValue(loggedIn);
    vi.spyOn(globalThis, "fetch").mockImplementation(
      () => new Promise<Response>(() => {}),
    );
    render(<CommentSection matchId={1} />);
    expect(screen.getByLabelText("评论加载中")).toBeInTheDocument();
  });

  test("AC-F1: success state renders comments", async () => {
    mockedUseUser.mockReturnValue(loggedIn);
    mockFetchList([comment()]);
    render(<CommentSection matchId={1} />);
    expect(await screen.findByText("爱丽丝")).toBeInTheDocument();
    expect(screen.getByText("这场踢得漂亮")).toBeInTheDocument();
  });

  test("AC-F1: empty state shows placeholder", async () => {
    mockedUseUser.mockReturnValue(loggedIn);
    mockFetchList([]);
    render(<CommentSection matchId={1} />);
    expect(await screen.findByText("暂无评论，来抢沙发")).toBeInTheDocument();
  });

  test("AC-F1: error state shows banner and retry recovers", async () => {
    mockedUseUser.mockReturnValue(loggedIn);
    let fail = true;
    vi.spyOn(globalThis, "fetch").mockImplementation(() => {
      if (fail) return Promise.reject(new Error("network"));
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({
          data: [comment()],
          pagination: { page: 1, pageSize: 10, total: 1 },
        }),
      } as unknown as Response);
    });
    render(<CommentSection matchId={1} />);
    expect(await screen.findByText("评论加载失败，请重试")).toBeInTheDocument();
    fail = false;
    await userEvent.click(screen.getByRole("button", { name: "重试" }));
    expect(await screen.findByText("这场踢得漂亮")).toBeInTheDocument();
  });

  test("AC-F2: guest sees login prompt with /login link and no textarea", async () => {
    mockedUseUser.mockReturnValue(guestUser);
    mockFetchList([]);
    render(<CommentSection matchId={1} />);
    expect(await screen.findByText("登录后可参与评论")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "登录" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(screen.queryByLabelText("评论内容")).toBeNull();
  });

  test("AC-F3: publish sends POST, clears textarea and refetches", async () => {
    mockedUseUser.mockReturnValue(loggedIn);
    const calls = mockFetchByPage(() => ({ items: [], total: 0 }));
    render(<CommentSection matchId={1} />);
    await screen.findByText("暂无评论，来抢沙发");
    const textarea = screen.getByLabelText("评论内容");
    await userEvent.type(textarea, "新评论");
    await userEvent.click(screen.getByRole("button", { name: "发表评论" }));
    await waitFor(() => {
      expect(
        calls.some(
          (c) =>
            c.method === "POST" && c.url.includes("/api/matches/1/comments"),
        ),
      ).toBe(true);
    });
    await waitFor(() => {
      expect(screen.getByLabelText("评论内容")).toHaveValue("");
    });
    const getCalls = calls.filter((c) => !c.method);
    await waitFor(() => {
      expect(getCalls.length).toBeGreaterThan(1);
    });
  });

  test("AC-F3: empty and overlong drafts are rejected without POST", async () => {
    mockedUseUser.mockReturnValue(loggedIn);
    const calls = mockFetchByPage(() => ({ items: [], total: 0 }));
    render(<CommentSection matchId={1} />);
    await screen.findByText("暂无评论，来抢沙发");
    const textarea = screen.getByLabelText("评论内容");

    await userEvent.type(textarea, "   ");
    await userEvent.click(screen.getByRole("button", { name: "发表评论" }));
    expect(screen.getByText("评论内容不能为空")).toBeInTheDocument();

    fireEvent.change(textarea, { target: { value: "长".repeat(501) } });
    await userEvent.click(screen.getByRole("button", { name: "发表评论" }));
    expect(screen.getByText("评论内容不能超过 500 字")).toBeInTheDocument();

    expect(calls.filter((c) => c.method === "POST")).toHaveLength(0);
  });

  test("AC-F4: delete button only for own comments, admin can delete all", async () => {
    mockedUseUser.mockReturnValue(loggedIn);
    const mockFetchWithComments = () => {
      vi.spyOn(globalThis, "fetch").mockImplementation(
        (input: RequestInfo | URL, init?: RequestInit) => {
          if (init?.method === "DELETE") {
            return Promise.resolve({
              ok: true,
              status: 204,
            } as unknown as Response);
          }
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({
              data: [
                comment({ id: 1, authorId: 3, nickname: "路人" }),
                comment({ id: 2, authorId: 2, nickname: "爱丽丝" }),
                comment({
                  id: 3,
                  authorId: 3,
                  nickname: "路人",
                  isDeleted: true,
                  content: null,
                }),
              ],
              pagination: { page: 1, pageSize: 10, total: 3 },
            }),
          } as unknown as Response);
        },
      );
    };
    mockFetchWithComments();
    const first = render(<CommentSection matchId={1} />);
    await screen.findByText("爱丽丝");
    expect(screen.getAllByRole("button", { name: "删除" })).toHaveLength(1);

    first.unmount();
    mockedUseUser.mockReturnValue(adminUser);
    mockFetchWithComments();
    render(<CommentSection matchId={1} />);
    await screen.findByText("该评论已被删除");
    expect(screen.getAllByRole("button", { name: "删除" })).toHaveLength(2);
  });

  test("AC-F5: soft-deleted comment shows placeholder, content hidden", async () => {
    mockedUseUser.mockReturnValue(loggedIn);
    mockFetchList([comment({ isDeleted: true, content: null })]);
    render(<CommentSection matchId={1} />);
    expect(await screen.findByText("该评论已被删除")).toBeInTheDocument();
    expect(screen.queryByText("这场踢得漂亮")).toBeNull();
  });

  test("AC-F5: delete sends DELETE and refetches list", async () => {
    mockedUseUser.mockReturnValue(loggedIn);
    const calls = mockFetchByPage(() => ({
      items: [comment({ id: 1, authorId: 2 })],
      total: 1,
    }));
    render(<CommentSection matchId={1} />);
    await screen.findByText("这场踢得漂亮");
    await userEvent.click(screen.getByRole("button", { name: "删除" }));
    await waitFor(() => {
      expect(
        calls.some(
          (c) => c.method === "DELETE" && c.url.includes("/api/comments/1"),
        ),
      ).toBe(true);
    });
    const getCalls = calls.filter((c) => !c.method);
    await waitFor(() => {
      expect(getCalls.length).toBeGreaterThan(1);
    });
  });

  test("AC-F6: pagination fetches page 2 and renders its data", async () => {
    mockedUseUser.mockReturnValue(loggedIn);
    const calls = mockFetchByPage((page) => {
      if (page === 2) {
        return {
          items: [comment({ id: 21, content: "第二页评论" })],
          total: 15,
        };
      }
      return { items: [comment()], total: 15 };
    });
    render(<CommentSection matchId={1} />);
    expect(await screen.findByText("这场踢得漂亮")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "第 2 页" }));
    expect(await screen.findByText("第二页评论")).toBeInTheDocument();
    expect(calls.some((c) => c.url.includes("page=2"))).toBe(true);
  });

  test("AC-F6: deleting last item on page 2 falls back to page 1", async () => {
    mockedUseUser.mockReturnValue(loggedIn);
    let deleted = false;
    const calls: Array<{ url: string; method?: string }> = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(
      (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        calls.push({ url, method: init?.method });
        if (init?.method === "DELETE") {
          deleted = true;
          return Promise.resolve({
            ok: true,
            status: 204,
          } as unknown as Response);
        }
        if (init?.method === "POST") {
          return Promise.resolve({
            ok: true,
            status: 201,
            json: async () => ({ data: comment({ content: "新评论" }) }),
          } as unknown as Response);
        }
        const match = url.match(/[?&]page=(\d+)/);
        const page = match ? Number(match[1]) : 1;
        let items: unknown[] = [];
        const total = 15;
        if (deleted && page === 2) {
          items = [];
        } else if (page === 2) {
          items = [comment({ id: 21, content: "第二页唯一评论" })];
        } else {
          items = [comment()];
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            data: items,
            pagination: { page, pageSize: 10, total },
          }),
        } as unknown as Response);
      },
    );
    render(<CommentSection matchId={1} />);
    expect(await screen.findByText("这场踢得漂亮")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "第 2 页" }));
    expect(await screen.findByText("第二页唯一评论")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "删除" }));
    await waitFor(() => {
      expect(calls[calls.length - 1].url).toContain("page=1");
    });
    expect(await screen.findByText("这场踢得漂亮")).toBeInTheDocument();
  });
});
