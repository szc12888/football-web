import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import MePage from "@/app/me/page";
import type { UserProfile } from "@/lib/types";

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
  FavoritesSection: () => <div data-testid="favorites-section">收藏区</div>,
}));
vi.mock("@/components/PredictionsSection", () => ({
  PredictionsSection: () => (
    <div data-testid="predictions-section">预测列表区</div>
  ),
}));

import { apiPatch } from "@/lib/api.client";
import { ApiError } from "@/lib/api-error";

const sampleUser: UserProfile = {
  id: 1,
  username: "alice",
  nickname: "爱丽丝",
  role: "user",
  isActive: true,
  bio: null,
  avatarUrl: null,
  createdAt: "2026-07-01T08:00:00.000Z",
  updatedAt: "2026-07-01T08:00:00.000Z",
};

const adminUser: UserProfile = { ...sampleUser, role: "admin" };

function mockAuth(user: UserProfile | null, refetch = vi.fn()) {
  mockUseUser.mockReturnValue({ user, loading: false, refetch });
  return refetch;
}

function mockFetchStats(
  stats = { total: 12, hit: 5, miss: 3, pending: 4 },
): ReturnType<typeof vi.spyOn> {
  return vi
    .spyOn(globalThis, "fetch")
    .mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/me/predictions/stats")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ data: stats }),
        } as unknown as Response);
      }
      return Promise.reject(new Error("unexpected fetch: " + url));
    });
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

/** 用户名行（p 标签 textContent 形如「用户名：alice」） */
const usernameRow = () =>
  screen.getByText((_c, el) => Boolean(el?.textContent === "用户名：alice"));

describe("MePage", () => {
  test("AC-07: redirects to /login when not authenticated", async () => {
    const { useRouter } = await import("next/navigation");
    const push = vi.fn();
    vi.mocked(useRouter).mockReturnValue({ push } as unknown as ReturnType<
      typeof useRouter
    >);

    mockAuth(null);

    render(<MePage />);
    expect(push).toHaveBeenCalledWith("/login");
  });

  test("AC-01: 三个标签渲染，默认基础资料，点击切换内容区", async () => {
    const user = userEvent.setup();
    mockAuth(sampleUser);
    mockFetchStats();

    render(<MePage />);
    expect(screen.getByRole("tab", { name: "基础资料" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "我的收藏" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "竞猜数据" })).toBeInTheDocument();
    expect(usernameRow()).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "我的收藏" }));
    expect(await screen.findByTestId("favorites-section")).toBeInTheDocument();
    expect(screen.queryByText(/用户名：alice/)).not.toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "竞猜数据" }));
    expect(
      await screen.findByTestId("predictions-section"),
    ).toBeInTheDocument();
  });

  test("AC-02: 基础资料展示用户名、角色徽章与注册时间", async () => {
    mockAuth(sampleUser);
    render(<MePage />);
    expect(usernameRow()).toBeInTheDocument();
    expect(screen.getByText("注册用户")).toBeInTheDocument();
    expect(screen.getByText(/注册于/)).toBeInTheDocument();
  });

  test("AC-02: admin 用户显示管理员徽章", async () => {
    mockAuth(adminUser);
    render(<MePage />);
    expect(screen.getByText("管理员")).toBeInTheDocument();
    expect(screen.queryByText("注册用户")).not.toBeInTheDocument();
  });

  test("AC-08: 更新昵称只提交 nickname 字段并刷新用户", async () => {
    const user = userEvent.setup();
    const refetch = vi.fn();
    mockAuth(sampleUser, refetch);
    vi.mocked(apiPatch).mockResolvedValue({
      data: { ...sampleUser, nickname: "新昵称" },
    });

    render(<MePage />);
    const input = screen.getByLabelText("昵称");
    await user.clear(input);
    await user.type(input, "新昵称");
    await user.click(screen.getByRole("button", { name: "保存资料" }));

    expect(apiPatch).toHaveBeenCalledTimes(1);
    expect(apiPatch).toHaveBeenCalledWith("/api/me/profile", {
      nickname: "新昵称",
    });
    expect(await screen.findByText("资料保存成功")).toBeInTheDocument();
    expect(refetch).toHaveBeenCalled();
  });

  test("AC-04: 编辑简介只提交 bio 字段", async () => {
    const user = userEvent.setup();
    mockAuth(sampleUser);
    vi.mocked(apiPatch).mockResolvedValue({
      data: { ...sampleUser, bio: "喜欢足球二十年" },
    });

    render(<MePage />);
    await user.type(screen.getByLabelText("简介"), "喜欢足球二十年");
    await user.click(screen.getByRole("button", { name: "保存资料" }));

    expect(apiPatch).toHaveBeenCalledTimes(1);
    expect(apiPatch).toHaveBeenCalledWith("/api/me/profile", {
      bio: "喜欢足球二十年",
    });
    expect(await screen.findByText("资料保存成功")).toBeInTheDocument();
  });

  test("AC-04: 简介清空提交 null 清除", async () => {
    const user = userEvent.setup();
    mockAuth({ ...sampleUser, bio: "旧简介" });
    vi.mocked(apiPatch).mockResolvedValue({
      data: { ...sampleUser, bio: null },
    });

    render(<MePage />);
    const bio = screen.getByLabelText("简介");
    await user.clear(bio);
    await user.click(screen.getByRole("button", { name: "保存资料" }));

    expect(apiPatch).toHaveBeenCalledWith("/api/me/profile", { bio: null });
  });

  test("AC-04: 简介超过 200 字提示错误且不提交", async () => {
    const user = userEvent.setup();
    mockAuth(sampleUser);

    render(<MePage />);
    // fireEvent.change 绕过 userEvent 的 maxLength 截断，注入超长简介
    fireEvent.change(screen.getByLabelText("简介"), {
      target: { value: "足".repeat(201) },
    });
    await user.click(screen.getByRole("button", { name: "保存资料" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "简介最多 200 字",
    );
    expect(apiPatch).not.toHaveBeenCalled();
  });

  test("AC-09: 修改密码成功", async () => {
    const user = userEvent.setup();
    mockAuth(sampleUser);
    vi.mocked(apiPatch).mockResolvedValue({ data: sampleUser });

    render(<MePage />);
    await user.type(screen.getByLabelText("旧密码"), "alice12345");
    await user.type(screen.getByLabelText("新密码"), "newpassword123");
    await user.click(screen.getByRole("button", { name: "保存密码" }));

    expect(apiPatch).toHaveBeenCalledWith("/api/me/password", {
      oldPassword: "alice12345",
      newPassword: "newpassword123",
    });
    expect(await screen.findByText("密码修改成功")).toBeInTheDocument();
  });

  test("AC-10: 旧密码错误显示错误提示", async () => {
    const user = userEvent.setup();
    mockAuth(sampleUser);
    vi.mocked(apiPatch).mockRejectedValue(
      new ApiError(401, "INVALID_CREDENTIALS", "用户名或密码错误"),
    );

    render(<MePage />);
    await user.type(screen.getByLabelText("旧密码"), "wrong");
    await user.type(screen.getByLabelText("新密码"), "newpassword123");
    await user.click(screen.getByRole("button", { name: "保存密码" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "用户名或密码错误",
    );
  });

  test("AC-03: 上传头像 FormData POST + refetch 刷新用户", async () => {
    const user = userEvent.setup();
    const refetch = vi.fn();
    mockAuth(sampleUser, refetch);
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ data: { avatarUrl: "/uploads/avatar-1-1.png" } }),
    } as unknown as Response);

    render(<MePage />);
    const file = new File(["png-bytes"], "avatar.png", { type: "image/png" });
    await user.upload(screen.getByLabelText("选择头像图片"), file);

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0][0]).toBe("/api/me/avatar");
    const init = fetchMock.mock.calls[0][1];
    expect(init?.method).toBe("POST");
    expect(init?.body).toBeInstanceOf(FormData);
    expect((init?.body as FormData).get("file")).toBe(file);
    expect(await screen.findByText("头像已更新")).toBeInTheDocument();
    expect(refetch).toHaveBeenCalled();
  });

  test("AC-03: 非图片文件提示错误且不发起请求", async () => {
    mockAuth(sampleUser);
    const fetchMock = vi.spyOn(globalThis, "fetch");

    render(<MePage />);
    // fireEvent.change 绕过 userEvent 的 accept 过滤（浏览器只允许匹配 accept 的文件进入）
    const file = new File(["text"], "note.txt", { type: "text/plain" });
    fireEvent.change(screen.getByLabelText("选择头像图片"), {
      target: { files: [file] },
    });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "仅支持图片文件",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("AC-03: 超过 2MB 提示错误且不发起请求", async () => {
    const user = userEvent.setup();
    mockAuth(sampleUser);
    const fetchMock = vi.spyOn(globalThis, "fetch");

    render(<MePage />);
    const big = new File([new Uint8Array(2 * 1024 * 1024 + 1)], "big.png", {
      type: "image/png",
    });
    await user.upload(screen.getByLabelText("选择头像图片"), big);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "图片大小不能超过 2MB",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("AC-01: 竞猜数据标签显示四张统计卡数值", async () => {
    const user = userEvent.setup();
    mockAuth(sampleUser);
    mockFetchStats({ total: 12, hit: 5, miss: 3, pending: 4 });

    render(<MePage />);
    await user.click(screen.getByRole("tab", { name: "竞猜数据" }));

    expect(await screen.findByText("总预测")).toBeInTheDocument();
    expect(screen.getByText("命中")).toBeInTheDocument();
    expect(screen.getByText("未中")).toBeInTheDocument();
    expect(screen.getByText("待定")).toBeInTheDocument();
    expect(screen.getByText("12")).toBeInTheDocument();
    expect(screen.getByText("5")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText("4")).toBeInTheDocument();
  });

  test("竞猜数据统计卡错误态显示重试并可恢复", async () => {
    const user = userEvent.setup();
    mockAuth(sampleUser);
    let fail = true;
    vi.spyOn(globalThis, "fetch").mockImplementation(() =>
      fail
        ? Promise.reject(new Error("network"))
        : Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({
              data: { total: 12, hit: 5, miss: 3, pending: 4 },
            }),
          } as unknown as Response),
    );

    render(<MePage />);
    await user.click(screen.getByRole("tab", { name: "竞猜数据" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "暂时无法加载竞猜统计",
    );
    fail = false;
    await user.click(screen.getByRole("button", { name: "重试" }));
    expect(await screen.findByText("总预测")).toBeInTheDocument();
  });
});
