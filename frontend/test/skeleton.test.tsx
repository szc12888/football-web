import { describe, test, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Skeleton } from "@/components/Skeleton";

describe("Skeleton", () => {
  test("renders with aria-busy and label", () => {
    const { container } = render(<Skeleton />);
    expect(container.firstChild).toHaveAttribute("aria-busy", "true");
    expect(screen.getByLabelText(/加载中/)).toBeInTheDocument();
  });
});
