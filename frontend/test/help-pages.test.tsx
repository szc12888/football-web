import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import HelpPage from "@/app/help/page";
import HelpFeaturesPage from "@/app/help/features/page";
import HelpMcpPage from "@/app/help/mcp/page";
import { CopyButton } from "@/components/CopyButton";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
  }: {
    href: string;
    children: React.ReactNode;
  }) => <a href={href}>{children}</a>,
}));

describe("AC-01: /help overview page", () => {
  test("renders intro, roles, entry cards and demo accounts", () => {
    render(<HelpPage />);
    expect(
      screen.getByRole("heading", { name: "帮助中心" }),
    ).toBeInTheDocument();
    expect(screen.getByText("用户角色")).toBeInTheDocument();
    for (const role of ["游客", "注册用户", "管理员"]) {
      expect(screen.getByText(role)).toBeInTheDocument();
    }
    const featuresLink = screen.getByRole("link", { name: /功能介绍/ });
    expect(featuresLink).toHaveAttribute("href", "/help/features");
    const mcpLink = screen.getByRole("link", { name: /MCP 接入/ });
    expect(mcpLink).toHaveAttribute("href", "/help/mcp");
    expect(screen.getByText(/alice \/ alice12345/)).toBeInTheDocument();
  });
});

describe("AC-02: /help/features page", () => {
  test("renders all core feature blocks", () => {
    render(<HelpFeaturesPage />);
    expect(
      screen.getByRole("heading", { name: "功能介绍" }),
    ).toBeInTheDocument();
    for (const title of [
      "赛程浏览",
      "球队体系",
      "积分榜与对阵图",
      "比分预测",
      "评论互动",
      "收藏与个人中心",
    ]) {
      expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
    }
  });
});

describe("AC-03: /help/mcp page", () => {
  test("renders prerequisites, credential config and client config", () => {
    render(<HelpMcpPage />);
    expect(
      screen.getByRole("heading", { name: "MCP 服务器接入" }),
    ).toBeInTheDocument();
    expect(screen.getByText("1. 前置条件")).toBeInTheDocument();
    expect(screen.getByText("2. 凭据配置")).toBeInTheDocument();
    expect(screen.getByText("3. 客户端配置")).toBeInTheDocument();
    // 该错误码出现在凭据配置段落与错误码表格两处
    expect(
      screen.getAllByText(/MCP_CREDENTIALS_NOT_CONFIGURED/).length,
    ).toBeGreaterThanOrEqual(2);
  });

  test("renders exactly 17 tools in the table", () => {
    render(<HelpMcpPage />);
    expect(screen.getByText("4. 工具清单（17 个）")).toBeInTheDocument();
    for (const tool of [
      "football_list_tournaments",
      "football_get_me",
      "football_submit_prediction",
      "football_post_comment",
    ]) {
      expect(screen.getByText(tool)).toBeInTheDocument();
    }
    const rows = screen
      .getAllByRole("row")
      .filter((row) => row.textContent?.includes("football_"));
    expect(rows).toHaveLength(17);
  });

  test("renders examples, error codes and security boundary", () => {
    render(<HelpMcpPage />);
    expect(screen.getByText("5. 自然语言调用示例")).toBeInTheDocument();
    expect(screen.getByText("6. 错误码说明")).toBeInTheDocument();
    expect(screen.getByText("7. 安全边界")).toBeInTheDocument();
    expect(screen.getByText("PREDICTION_LOCKED")).toBeInTheDocument();
    expect(screen.getByText("MCP_AUTH_FAILED")).toBeInTheDocument();
    expect(screen.getByText(/零凭据字面量/)).toBeInTheDocument();
  });
});

describe("AC-05: CopyButton", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  test("copies text and shows success feedback", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    // jsdom 的 navigator.clipboard 是只读 getter，用 defineProperty 注入 mock
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    render(<CopyButton text="hello" />);
    await user.click(screen.getByRole("button", { name: "复制" }));
    expect(writeText).toHaveBeenCalledWith("hello");
    expect(await screen.findByText("已复制")).toBeInTheDocument();
  });
});
