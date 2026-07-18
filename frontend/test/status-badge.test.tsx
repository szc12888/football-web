import { describe, test, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { StatusBadge } from "@/components/StatusBadge";

describe("StatusBadge", () => {
  test("renders Chinese label for each status", () => {
    const { rerender } = render(<StatusBadge status="scheduled" />);
    expect(screen.getByText("未开始")).toBeInTheDocument();
    rerender(<StatusBadge status="in_progress" />);
    expect(screen.getByText("进行中")).toBeInTheDocument();
    rerender(<StatusBadge status="finished" />);
    expect(screen.getByText("已结束")).toBeInTheDocument();
  });

  test("no role attribute (let screen reader read text naturally)", () => {
    const { container } = render(<StatusBadge status="finished" />);
    expect(container.firstChild).not.toHaveAttribute("role");
  });
});
