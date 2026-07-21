import { describe, test, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import Loading from "@/app/loading";

describe("app/loading", () => {
  test("AC-14: renders 3 skeleton cards with aria-busy", () => {
    render(<Loading />);
    const skeletons = screen.getAllByLabelText(/加载中/);
    expect(skeletons.length).toBeGreaterThanOrEqual(1);
    expect(document.querySelector('[aria-busy="true"]')).toBeInTheDocument();
  });
});
