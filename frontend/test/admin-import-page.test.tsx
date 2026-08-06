import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/lib/api-error";

vi.mock("@/lib/auth-context", () => ({ useUser: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/lib/api.client", () => ({
  apiPost: vi.fn(),
}));

import { useUser } from "@/lib/auth-context";
import { apiPost } from "@/lib/api.client";
import AdminImportPage from "@/app/admin/import/page";

const mockedUseUser = vi.mocked(useUser);
const mockedApiPost = vi.mocked(apiPost);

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

const successResult = {
  data: {
    imported: { tournaments: 0, teams: 2, players: 0, matches: 0 },
    skipped: 1,
    errors: [],
  },
};

function setJson(value: string) {
  fireEvent.change(screen.getByLabelText("JSON 数据"), {
    target: { value },
  });
}

function renderPage() {
  mockedUseUser.mockReturnValue(adminUser);
  render(<AdminImportPage />);
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("admin/import 数据导入（016 AC 前端）", () => {
  test("默认赛事类型：JSON.parse 后 POST 导入，成功展示 imported 计数与 skipped", async () => {
    mockedApiPost.mockResolvedValue(successResult);
    const user = userEvent.setup();
    renderPage();

    setJson('[{"name":"2026 世界杯"}]');
    await user.click(screen.getByRole("button", { name: "校验并导入" }));

    await waitFor(() => expect(mockedApiPost).toHaveBeenCalledTimes(1));
    expect(mockedApiPost).toHaveBeenCalledWith(
      "/api/admin/import?type=tournaments",
      [{ name: "2026 世界杯" }],
    );
    expect(await screen.findByText("导入成功")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.getByText(/跳过（已存在）：1/)).toBeInTheDocument();
  });

  test("切换到球队类型：请求带 type=teams", async () => {
    mockedApiPost.mockResolvedValue({
      data: {
        imported: { tournaments: 0, teams: 1, players: 0, matches: 0 },
        skipped: 0,
        errors: [],
      },
    });
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole("button", { name: "球队" }));
    setJson('[{"name":"红狼"}]');
    await user.click(screen.getByRole("button", { name: "校验并导入" }));

    await waitFor(() =>
      expect(mockedApiPost).toHaveBeenCalledWith(
        "/api/admin/import?type=teams",
        [{ name: "红狼" }],
      ),
    );
  });

  test("JSON 语法错误：显示格式错误提示且不发起请求", async () => {
    const user = userEvent.setup();
    renderPage();

    setJson('{"name":');
    await user.click(screen.getByRole("button", { name: "校验并导入" }));

    expect(await screen.findByText(/JSON 格式错误/)).toBeInTheDocument();
    expect(mockedApiPost).not.toHaveBeenCalled();
  });

  test("顶层非数组：显示提示且不发起请求", async () => {
    const user = userEvent.setup();
    renderPage();

    setJson('{"name":"红狼"}');
    await user.click(screen.getByRole("button", { name: "校验并导入" }));

    expect(await screen.findByText(/顶层必须是数组/)).toBeInTheDocument();
    expect(mockedApiPost).not.toHaveBeenCalled();
  });

  test("400 IMPORT_FAILED：错误横幅 + 逐条错误列表 + 重试后成功", async () => {
    mockedApiPost.mockRejectedValueOnce(
      new ApiError(400, "IMPORT_FAILED", "导入失败", [
        { index: 1, field: "name", message: "缺少队名" },
        { index: 2, field: "position", message: "位置不合法" },
      ]),
    );
    mockedApiPost.mockResolvedValueOnce(successResult);
    const user = userEvent.setup();
    renderPage();

    setJson('[{"name":"红狼"}]');
    await user.click(screen.getByRole("button", { name: "校验并导入" }));

    expect(await screen.findByText("导入失败")).toBeInTheDocument();
    expect(screen.getByText("第 1 条 · name")).toBeInTheDocument();
    expect(screen.getByText("缺少队名")).toBeInTheDocument();
    expect(screen.getByText("第 2 条 · position")).toBeInTheDocument();
    expect(screen.getByText("位置不合法")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "重试" }));
    expect(await screen.findByText("导入成功")).toBeInTheDocument();
  });

  test("400 无 errors 数组：仅展示 message", async () => {
    mockedApiPost.mockRejectedValueOnce(
      new ApiError(400, "IMPORT_FAILED", "body 不是 JSON 数组"),
    );
    const user = userEvent.setup();
    renderPage();

    setJson("[]");
    await user.click(screen.getByRole("button", { name: "校验并导入" }));

    expect(await screen.findByText("body 不是 JSON 数组")).toBeInTheDocument();
    expect(screen.queryByText(/第 \d+ 条/)).not.toBeInTheDocument();
  });

  test("选择本地 .json 文件：内容填入文本域", async () => {
    class FakeFileReader {
      result: string | null = "";
      onload: (() => void) | null = null;
      readAsText(file: File) {
        void file.text().then((text) => {
          this.result = text;
          this.onload?.();
        });
      }
    }
    vi.stubGlobal("FileReader", FakeFileReader);
    const user = userEvent.setup();
    renderPage();

    const file = new File(['[{"name":"红狼"}]'], "teams.json", {
      type: "application/json",
    });
    await user.upload(screen.getByLabelText("选择文件"), file);

    await waitFor(() =>
      expect(screen.getByLabelText("JSON 数据")).toHaveValue(
        '[{"name":"红狼"}]',
      ),
    );
  });

  test("加载中：按钮禁用并显示进行中文案", async () => {
    let resolvePost: (v: typeof successResult) => void = () => {};
    mockedApiPost.mockReturnValueOnce(
      new Promise((resolve) => {
        resolvePost = resolve;
      }),
    );
    const user = userEvent.setup();
    renderPage();

    setJson("[]");
    await user.click(screen.getByRole("button", { name: "校验并导入" }));

    expect(screen.getByRole("button", { name: /校验并导入中/ })).toBeDisabled();
    resolvePost(successResult);
    expect(await screen.findByText("导入成功")).toBeInTheDocument();
  });
});
