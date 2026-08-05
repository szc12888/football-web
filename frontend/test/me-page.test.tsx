import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import MePage from "@/app/me/page";

const { mockUseUser } = vi.hoisted(() => ({ mockUseUser: vi.fn() }));

vi.mock("@/lib/api.client", () => ({
  apiPatch: vi.fn(),
}));

vi.mock("@/lib/auth-context", () => ({
  useUser: mockUseUser,
}));

vi.mock("next/navigation", () => ({
  useRouter: vi.fn(() => ({ push: vi.fn() })),
}));

vi.mock("@/components/FavoritesSection", () => ({
  FavoritesSection: () => null,
}));
vi.mock("@/components/PredictionsSection", () => ({
  PredictionsSection: () => null,
}));

import { apiPatch } from "@/lib/api.client";
import { ApiError } from "@/lib/api-error";

const sampleUser = {
  id: 1,
  username: "alice",
  nickname: "爱丽丝",
  role: "user" as const,
  isActive: true,
  createdAt: "",
  updatedAt: "",
};

describe("MePage", () => {
  test("AC-07: redirects to /login when not authenticated", async () => {
    const { useRouter } = await import("next/navigation");
    const push = vi.fn();
    vi.mocked(useRouter).mockReturnValue({ push } as unknown as ReturnType<
      typeof useRouter
    >);

    mockUseUser.mockReturnValue({
      user: null,
      loading: false,
      refetch: vi.fn(),
    });

    render(<MePage />);
    expect(push).toHaveBeenCalledWith("/login");
  });

  test("AC-08: updates nickname successfully", async () => {
    const user = userEvent.setup();
    const refetch = vi.fn();
    mockUseUser.mockReturnValue({ user: sampleUser, loading: false, refetch });

    vi.mocked(apiPatch).mockResolvedValue({
      data: { ...sampleUser, nickname: "新昵称" },
    });

    render(<MePage />);
    const input = screen.getByLabelText("昵称");
    await user.clear(input);
    await user.type(input, "新昵称");
    await user.click(screen.getAllByText("保存")[0]);

    expect(apiPatch).toHaveBeenCalledWith("/api/me/profile", {
      nickname: "新昵称",
    });
    expect(await screen.findByText("昵称修改成功")).toBeInTheDocument();
    expect(refetch).toHaveBeenCalled();
  });

  test("AC-10: shows error on wrong old password", async () => {
    const user = userEvent.setup();
    mockUseUser.mockReturnValue({
      user: sampleUser,
      loading: false,
      refetch: vi.fn(),
    });

    vi.mocked(apiPatch).mockRejectedValue(
      new ApiError(401, "INVALID_CREDENTIALS", "用户名或密码错误"),
    );

    render(<MePage />);
    await user.type(screen.getByLabelText("旧密码"), "wrong");
    await user.type(screen.getByLabelText("新密码"), "newpassword123");
    await user.click(screen.getAllByText("保存")[1]);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "用户名或密码错误",
    );
  });

  test("AC-09: changes password successfully", async () => {
    const user = userEvent.setup();
    mockUseUser.mockReturnValue({
      user: sampleUser,
      loading: false,
      refetch: vi.fn(),
    });

    vi.mocked(apiPatch).mockResolvedValue({ data: sampleUser });

    render(<MePage />);
    await user.type(screen.getByLabelText("旧密码"), "alice12345");
    await user.type(screen.getByLabelText("新密码"), "newpassword123");
    await user.click(screen.getAllByText("保存")[1]);

    expect(apiPatch).toHaveBeenCalledWith("/api/me/password", {
      oldPassword: "alice12345",
      newPassword: "newpassword123",
    });
    expect(await screen.findByText("密码修改成功")).toBeInTheDocument();
  });
});
