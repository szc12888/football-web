import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import LoginPage from "@/app/login/page";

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

describe("LoginPage", () => {
  test("AC-03: submits form and redirects on success", async () => {
    const user = userEvent.setup();
    const { useRouter } = await import("next/navigation");
    const push = vi.fn();
    vi.mocked(useRouter).mockReturnValue({ push } as unknown as ReturnType<
      typeof useRouter
    >);

    vi.mocked(apiPost).mockResolvedValue({
      data: {
        id: 1,
        username: "alice",
        nickname: "爱丽丝",
        role: "user",
        isActive: true,
        createdAt: "",
        updatedAt: "",
      },
    });

    render(<LoginPage />);
    await user.type(screen.getByLabelText("用户名"), "alice");
    await user.type(screen.getByLabelText("密码"), "alice12345");
    await user.click(screen.getByRole("button", { name: "登录" }));

    expect(apiPost).toHaveBeenCalledWith("/api/auth/login", {
      username: "alice",
      password: "alice12345",
    });
    expect(push).toHaveBeenCalledWith("/");
  });

  test("AC-04: shows error message on wrong credentials", async () => {
    const user = userEvent.setup();
    vi.mocked(apiPost).mockRejectedValue(
      new ApiError(401, "INVALID_CREDENTIALS", "用户名或密码错误"),
    );

    render(<LoginPage />);
    await user.type(screen.getByLabelText("用户名"), "alice");
    await user.type(screen.getByLabelText("密码"), "wrong");
    await user.click(screen.getByRole("button", { name: "登录" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "用户名或密码错误",
    );
  });

  test("has link to register page", () => {
    render(<LoginPage />);
    expect(screen.getByText("注册").closest("a")).toHaveAttribute(
      "href",
      "/register",
    );
  });
});
