import { describe, test, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { EmptyState } from "@/components/EmptyState";

describe("EmptyState", () => {
  test("renders message with role=status", () => {
    render(<EmptyState message="暂无赛事" />);
    const el = screen.getByRole("status");
    expect(el).toHaveTextContent("暂无赛事");
  });
});
