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

  test("scheduled with past kickoff shows in-progress", () => {
    render(<StatusBadge status="scheduled" kickoffAt="2020-01-01T00:00:00Z" />);
    expect(screen.getByText("进行中")).toBeInTheDocument();
  });

  test("scheduled with future kickoff shows not started", () => {
    render(<StatusBadge status="scheduled" kickoffAt="2099-01-01T00:00:00Z" />);
    expect(screen.getByText("未开始")).toBeInTheDocument();
  });

  test("no role attribute (let screen reader read text naturally)", () => {
    const { container } = render(<StatusBadge status="finished" />);
    expect(container.firstChild).not.toHaveAttribute("role");
  });
});
