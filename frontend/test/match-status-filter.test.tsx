import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MatchStatusFilter } from "@/components/MatchStatusFilter";

describe("MatchStatusFilter", () => {
  test("renders 4 radio options inside fieldset", () => {
    render(<MatchStatusFilter current={undefined} onChange={() => {}} />);
    expect(screen.getByRole("group", { name: "比赛状态" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "全部" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "未开始" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "进行中" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "已结束" })).toBeInTheDocument();
  });

  test("clicking 已结束 calls onChange with 'finished'", async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<MatchStatusFilter current={undefined} onChange={onChange} />);
    await user.click(screen.getByRole("radio", { name: "已结束" }));
    expect(onChange).toHaveBeenCalledWith("finished");
  });

  test("clicking 全部 calls onChange with undefined", async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<MatchStatusFilter current={"finished"} onChange={onChange} />);
    await user.click(screen.getByRole("radio", { name: "全部" }));
    expect(onChange).toHaveBeenCalledWith(undefined);
  });
});
