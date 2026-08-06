import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/lib/auth-context", () => ({ useUser: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/lib/api.client", () => ({
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiPatch: vi.fn(),
  apiPut: vi.fn(),
}));

import { useUser } from "@/lib/auth-context";
import { apiPatch } from "@/lib/api.client";
import AdminTournamentsPage from "@/app/admin/matches/page";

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

const tournaments = [
  { id: 1, name: "示例超级杯", year: "2026", country: "CN", createdAt: "" },
  {
    id: 2,
    name: "2026 世界杯",
    year: "2026",
    country: "US/CA/MX",
    createdAt: "",
  },
];

function mockFetch() {
  vi.spyOn(globalThis, "fetch").mockImplementation(
    (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("/api/tournaments")) {
        const u = new URL(url, "http://localhost");
        const q = u.searchParams.get("q") ?? "";
        const list = q
          ? tournaments.filter((t) => t.name.includes(q))
          : tournaments;
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ data: list }),
        } as unknown as Response);
      }
      if (init?.method === "DELETE") {
        return Promise.resolve({
          ok: true,
          status: 204,
          json: async () => ({}),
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

describe("admin/matches 赛事列表（017b AC-09）", () => {
  test("渲染赛事列表并可进入赛事管理链接", async () => {
    mockedUseUser.mockReturnValue(adminUser);
    mockFetch();
    render(<AdminTournamentsPage />);

    expect(await screen.findByText("示例超级杯")).toBeInTheDocument();
    expect(screen.getByText("2026 世界杯")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /示例超级杯/ });
    expect(link).toHaveAttribute("href", "/admin/matches/1");
  });

  test("搜索框过滤赛事", async () => {
    mockedUseUser.mockReturnValue(adminUser);
    mockFetch();
    render(<AdminTournamentsPage />);
    await screen.findByText("示例超级杯");

    const search = screen.getByLabelText("搜索赛事");
    fireEvent.change(search, { target: { value: "世界杯" } });

    await waitFor(() => {
      expect(screen.queryByText("示例超级杯")).not.toBeInTheDocument();
    });
    expect(screen.getByText("2026 世界杯")).toBeInTheDocument();
  });

  test("删除赛事：确认后调用 DELETE", async () => {
    mockedUseUser.mockReturnValue(adminUser);
    mockFetch();
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<AdminTournamentsPage />);
    await screen.findByText("示例超级杯");

    const deleteButtons = screen.getAllByRole("button", { name: "删除" });
    await userEvent.click(deleteButtons[0]);

    await waitFor(() => {
      const del = vi
        .mocked(globalThis.fetch)
        .mock.calls.find(([, init]) => init?.method === "DELETE");
      expect(del?.[0]).toBe("/api/admin/tournaments/1");
    });
    confirmSpy.mockRestore();
  });

  test("修改赛事信息：打开编辑弹窗并提交 PATCH", async () => {
    mockedUseUser.mockReturnValue(adminUser);
    mockFetch();
    vi.mocked(apiPatch).mockResolvedValue({
      data: {
        id: 1,
        name: "示例超级杯·改名",
        year: "2026",
        country: "CN",
        createdAt: "",
      },
    } as never);
    render(<AdminTournamentsPage />);
    await screen.findByText("示例超级杯");

    const editButtons = screen.getAllByRole("button", {
      name: "修改赛事信息",
    });
    await userEvent.click(editButtons[0]);

    expect(
      await screen.findByRole("heading", { name: "修改赛事信息" }),
    ).toBeInTheDocument();
    const nameInput = screen.getByLabelText("赛事名称") as HTMLInputElement;
    expect(nameInput.value).toBe("示例超级杯");
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, "示例超级杯·改名");

    await userEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() =>
      expect(apiPatch).toHaveBeenCalledWith(
        "/api/admin/tournaments/1",
        expect.objectContaining({ name: "示例超级杯·改名" }),
      ),
    );
  });
});
