import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Header } from "@/components/Header";

vi.mock("@/lib/auth-context", () => ({ useUser: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/ThemeToggle", () => ({ ThemeToggle: () => null }));

import { useUser } from "@/lib/auth-context";

describe("Header", () => {
  test("AC-01: shows login and register links when not authenticated", () => {
    vi.mocked(useUser).mockReturnValue({
      user: null,
      loading: false,
      refetch: vi.fn(),
    });
    render(<Header />);
    expect(screen.getByRole("link", { name: "登录" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "注册" })).toBeInTheDocument();
  });

  test("AC-01: login link points to /login", () => {
    vi.mocked(useUser).mockReturnValue({
      user: null,
      loading: false,
      refetch: vi.fn(),
    });
    render(<Header />);
    expect(screen.getByRole("link", { name: "登录" })).toHaveAttribute(
      "href",
      "/login",
    );
  });

  test("AC-02: shows nickname when authenticated", () => {
    vi.mocked(useUser).mockReturnValue({
      user: {
        id: 1,
        username: "alice",
        nickname: "爱丽丝",
        role: "user",
        isActive: true,
        createdAt: "",
        updatedAt: "",
      },
      loading: false,
      refetch: vi.fn(),
    });
    render(<Header />);
    expect(screen.getByText("爱丽丝")).toBeInTheDocument();
  });

  test("AC-02: dropdown shows 个人中心 and 登出", async () => {
    const user = userEvent.setup();
    vi.mocked(useUser).mockReturnValue({
      user: {
        id: 1,
        username: "alice",
        nickname: "爱丽丝",
        role: "user",
        isActive: true,
        createdAt: "",
        updatedAt: "",
      },
      loading: false,
      refetch: vi.fn(),
    });
    render(<Header />);
    await user.click(screen.getByText("爱丽丝"));
    expect(screen.getByText("个人中心")).toBeInTheDocument();
    expect(screen.getByText("登出")).toBeInTheDocument();
  });

  test("019a: 导航含「球员」入口指向 /players", () => {
    vi.mocked(useUser).mockReturnValue({
      user: null,
      loading: false,
      refetch: vi.fn(),
    });
    render(<Header />);
    expect(screen.getByRole("link", { name: "球员" })).toHaveAttribute(
      "href",
      "/players",
    );
  });

  test("shows skeleton while loading", () => {
    vi.mocked(useUser).mockReturnValue({
      user: null,
      loading: true,
      refetch: vi.fn(),
    });
    const { container } = render(<Header />);
    expect(container.querySelector(".animate-pulse")).toBeInTheDocument();
  });

  test("019b: admin 用户菜单显示「球员管理」入口", async () => {
    const user = userEvent.setup();
    vi.mocked(useUser).mockReturnValue({
      user: {
        id: 1,
        username: "admin",
        nickname: "管理员",
        role: "admin",
        isActive: true,
        createdAt: "",
        updatedAt: "",
      },
      loading: false,
      refetch: vi.fn(),
    });
    render(<Header />);
    await user.click(screen.getByText("管理员"));
    const entry = screen.getByRole("button", { name: "球员管理" });
    expect(entry).toBeInTheDocument();
  });

  test("019b: 普通用户菜单不显示「球员管理」入口", async () => {
    const user = userEvent.setup();
    vi.mocked(useUser).mockReturnValue({
      user: {
        id: 2,
        username: "alice",
        nickname: "爱丽丝",
        role: "user",
        isActive: true,
        createdAt: "",
        updatedAt: "",
      },
      loading: false,
      refetch: vi.fn(),
    });
    render(<Header />);
    await user.click(screen.getByText("爱丽丝"));
    expect(
      screen.queryByRole("button", { name: "球员管理" }),
    ).not.toBeInTheDocument();
  });

  test("015: admin 用户菜单显示「球队管理」入口", async () => {
    const user = userEvent.setup();
    vi.mocked(useUser).mockReturnValue({
      user: {
        id: 1,
        username: "admin",
        nickname: "管理员",
        role: "admin",
        isActive: true,
        createdAt: "",
        updatedAt: "",
      },
      loading: false,
      refetch: vi.fn(),
    });
    render(<Header />);
    await user.click(screen.getByText("管理员"));
    const entry = screen.getByRole("button", { name: "球队管理" });
    expect(entry).toBeInTheDocument();
  });

  test("016: admin 用户菜单显示「数据导入」入口", async () => {
    const user = userEvent.setup();
    vi.mocked(useUser).mockReturnValue({
      user: {
        id: 1,
        username: "admin",
        nickname: "管理员",
        role: "admin",
        isActive: true,
        createdAt: "",
        updatedAt: "",
      },
      loading: false,
      refetch: vi.fn(),
    });
    render(<Header />);
    await user.click(screen.getByText("管理员"));
    const entry = screen.getByRole("button", { name: "数据导入" });
    expect(entry).toBeInTheDocument();
  });

  test("016: 普通用户菜单不显示「数据导入」入口", async () => {
    const user = userEvent.setup();
    vi.mocked(useUser).mockReturnValue({
      user: {
        id: 2,
        username: "alice",
        nickname: "爱丽丝",
        role: "user",
        isActive: true,
        createdAt: "",
        updatedAt: "",
      },
      loading: false,
      refetch: vi.fn(),
    });
    render(<Header />);
    await user.click(screen.getByText("爱丽丝"));
    expect(
      screen.queryByRole("button", { name: "数据导入" }),
    ).not.toBeInTheDocument();
  });

  test("015: 普通用户菜单不显示「球队管理」入口", async () => {
    const user = userEvent.setup();
    vi.mocked(useUser).mockReturnValue({
      user: {
        id: 2,
        username: "alice",
        nickname: "爱丽丝",
        role: "user",
        isActive: true,
        createdAt: "",
        updatedAt: "",
      },
      loading: false,
      refetch: vi.fn(),
    });
    render(<Header />);
    await user.click(screen.getByText("爱丽丝"));
    expect(
      screen.queryByRole("button", { name: "球队管理" }),
    ).not.toBeInTheDocument();
  });
});
