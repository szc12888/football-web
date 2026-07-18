import { describe, test, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Card } from "@/components/Card";

describe("Card", () => {
  test("renders title and children", () => {
    render(
      <Card title={<h3 id="t1">示例超级杯</h3>}>
        <p>2026</p>
      </Card>,
    );
    expect(screen.getByText("示例超级杯")).toBeInTheDocument();
    expect(screen.getByText("2026")).toBeInTheDocument();
  });
});
