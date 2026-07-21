import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ErrorBoundary from "@/app/error";

vi.mock("@/lib/api.client", () => ({
  apiClientGet: vi.fn().mockRejectedValue(new Error("network down")),
}));

describe("app/error", () => {
  test("AC-14: renders ErrorState and calls reset on retry", async () => {
    const reset = vi.fn();
    render(<ErrorBoundary error={new Error("boom")} reset={reset} />);
    expect(screen.getByRole("alert")).toHaveTextContent("出错了");
    await userEvent.click(screen.getByRole("button", { name: /重试/ }));
    expect(reset).toHaveBeenCalled();
  });
});
