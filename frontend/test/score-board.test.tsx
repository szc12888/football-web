import { describe, test, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { ScoreBoard } from "@/components/ScoreBoard";

describe("ScoreBoard", () => {
  test("renders visible score with accessible label", () => {
    render(<ScoreBoard homeScore={2} awayScore={1} />);
    const el = screen.getByLabelText("2 比 1");
    expect(el).toHaveTextContent("2");
    expect(el).toHaveTextContent("1");
  });

  test("colon is aria-hidden", () => {
    const { container } = render(<ScoreBoard homeScore={0} awayScore={0} />);
    const colon = container.querySelector('[aria-hidden="true"]');
    expect(colon).toBeInTheDocument();
    expect(colon?.textContent).toBe(":");
  });
});
