import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import RegisterPage from "@/app/register/page";

vi.mock("@/lib/api.client", () => ({
  apiPost: vi.fn(),
}));

vi.mock("@/lib/auth-context", () => ({
  useUser: vi.fn(() => ({ user: null, loading: false, refetch: vi.fn() })),
}));

vi.mock("next/navigation", () => ({
  useRouter: vi.fn(() => ({ push: vi.fn() })),
}));

import { apiPost } from "@/lib/api.client";
import { ApiError } from "@/lib/api-error";

describe("RegisterPage", () => {
  test("AC-05: submits form and redirects on success", async () => {
    const user = userEvent.setup();
    const { useRouter } = await import("next/navigation");
    const push = vi.fn();
    vi.mocked(useRouter).mockReturnValue({ push } as unknown as ReturnType<
      typeof useRouter
    >);

    vi.mocked(apiPost).mockResolvedValue({
      data: {
        id: 2,
        username: "newuser",
        nickname: "newuser",
        role: "user",
        isActive: true,
        createdAt: "",
        updatedAt: "",
      },
    });

    render(<RegisterPage />);
    await user.type(screen.getByLabelText("用户名"), "newuser");
    await user.type(screen.getByLabelText("密码"), "password123");
    await user.click(screen.getByRole("button", { name: "注册" }));

    expect(apiPost).toHaveBeenCalledWith("/api/auth/register", {
      username: "newuser",
      password: "password123",
      nickname: undefined,
    });
    expect(push).toHaveBeenCalledWith("/");
  });

  test("AC-06: shows error on username taken", async () => {
    const user = userEvent.setup();
    vi.mocked(apiPost).mockRejectedValue(
      new ApiError(409, "USERNAME_TAKEN", "用户名已存在"),
    );

    render(<RegisterPage />);
    await user.type(screen.getByLabelText("用户名"), "alice");
    await user.type(screen.getByLabelText("密码"), "password123");
    await user.click(screen.getByRole("button", { name: "注册" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("用户名已存在");
  });

  test("shows error when password too short", async () => {
    const user = userEvent.setup();
    render(<RegisterPage />);
    await user.type(screen.getByLabelText("用户名"), "newuser");
    await user.type(screen.getByLabelText("密码"), "short");
    await user.click(screen.getByRole("button", { name: "注册" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "密码长度至少为 8 位",
    );
  });

  test("has link to login page", () => {
    render(<RegisterPage />);
    expect(screen.getByText("登录").closest("a")).toHaveAttribute(
      "href",
      "/login",
    );
  });
});
