import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ErrorState } from "@/components/ErrorState";

describe("ErrorState", () => {
  test("renders message with role=alert", () => {
    render(<ErrorState message="加载失败" />);
    expect(screen.getByRole("alert")).toHaveTextContent("加载失败");
  });

  test("retry button triggers onRetry", async () => {
    const onRetry = vi.fn();
    const user = userEvent.setup();
    render(<ErrorState message="加载失败" onRetry={onRetry} />);
    await user.click(screen.getByRole("button", { name: "重试" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  test("does not render retry button when onRetry undefined", () => {
    render(<ErrorState message="加载失败" />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
