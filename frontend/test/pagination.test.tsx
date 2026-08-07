import { describe, test, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  MemoryRouter,
  useSearchParams as useReactSearchParams,
  useNavigate,
} from "react-router-dom";
import { Pagination } from "@/components/Pagination";

vi.mock("next/navigation", () => ({
  useSearchParams: () => useReactSearchParams()[0],
  useRouter: () => {
    const navigate = useNavigate();
    return { push: (url: string) => navigate(url) };
  },
}));

function wrap(initialPath: string, children: React.ReactNode) {
  return <MemoryRouter initialEntries={[initialPath]}>{children}</MemoryRouter>;
}

describe("Pagination", () => {
  test("≤5 页全显（3 页全部渲染，无步进按钮）", () => {
    render(wrap("/?page=1", <Pagination page={1} pageSize={20} total={50} />));
    expect(
      screen.getByRole("navigation", { name: "分页" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "第 1 页" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("button", { name: "第 2 页" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "第 3 页" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "向前 5 页" })).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "向后 5 页" }),
    ).not.toBeDisabled();
  });

  test(">5 页：第 1 页显示窗口 1-5，不显示 6", () => {
    render(wrap("/?page=1", <Pagination page={1} pageSize={20} total={200} />));
    expect(screen.getByRole("button", { name: "第 1 页" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "第 5 页" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "第 6 页" })).toBeNull();
    expect(screen.getByRole("button", { name: "向前 5 页" })).toBeDisabled();
  });

  test(">5 页：当前页居中（10 页第 5 页显示 3-7）", () => {
    render(wrap("/?page=5", <Pagination page={5} pageSize={20} total={200} />));
    expect(screen.getByRole("button", { name: "第 3 页" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "第 7 页" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "第 2 页" })).toBeNull();
    expect(screen.getByRole("button", { name: "第 5 页" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  test(">5 页：末页窗口 6-10（钳制不越界）", () => {
    render(
      wrap("/?page=10", <Pagination page={10} pageSize={20} total={200} />),
    );
    expect(screen.getByRole("button", { name: "第 6 页" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "第 10 页" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "第 5 页" })).toBeNull();
    expect(screen.getByRole("button", { name: "向后 5 页" })).toBeDisabled();
  });

  test("<< 向前 5 页（8 → 3）", async () => {
    const user = userEvent.setup();
    render(wrap("/?page=8", <Pagination page={8} pageSize={20} total={200} />));
    await user.click(screen.getByRole("button", { name: "向前 5 页" }));
    expect(screen.getByRole("button", { name: "第 3 页" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  test("<< 越界钳制到 1（2 → 1）", async () => {
    const user = userEvent.setup();
    render(wrap("/?page=2", <Pagination page={2} pageSize={20} total={200} />));
    await user.click(screen.getByRole("button", { name: "向前 5 页" }));
    expect(screen.getByRole("button", { name: "第 1 页" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  test(">> 向后 5 页（3 → 8）", async () => {
    const user = userEvent.setup();
    render(wrap("/?page=3", <Pagination page={3} pageSize={20} total={200} />));
    await user.click(screen.getByRole("button", { name: "向后 5 页" }));
    expect(screen.getByRole("button", { name: "第 8 页" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  test(">> 越界钳制到末页（9 → 10）", async () => {
    const user = userEvent.setup();
    render(wrap("/?page=9", <Pagination page={9} pageSize={20} total={200} />));
    await user.click(screen.getByRole("button", { name: "向后 5 页" }));
    expect(screen.getByRole("button", { name: "第 10 页" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  test("输入页码点击跳转（7）", async () => {
    const user = userEvent.setup();
    render(wrap("/?page=1", <Pagination page={1} pageSize={20} total={200} />));
    await user.type(screen.getByLabelText("跳转页码"), "7");
    await user.click(screen.getByRole("button", { name: "跳转" }));
    expect(screen.getByRole("button", { name: "第 7 页" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  test("输入页码回车跳转", async () => {
    const user = userEvent.setup();
    render(wrap("/?page=1", <Pagination page={1} pageSize={20} total={200} />));
    await user.type(screen.getByLabelText("跳转页码"), "7{Enter}");
    expect(screen.getByRole("button", { name: "第 7 页" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  test("非法页码（0/99/非数字）忽略，URL 不变", async () => {
    const user = userEvent.setup();
    render(wrap("/?page=1", <Pagination page={1} pageSize={20} total={200} />));
    const input = screen.getByLabelText("跳转页码");
    await user.type(input, "99{Enter}");
    await user.type(input, "0{Enter}");
    fireEvent.change(input, { target: { value: "abc" } });
    await user.click(screen.getByRole("button", { name: "跳转" }));
    expect(screen.getByRole("button", { name: "第 1 页" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("button", { name: "第 2 页" })).not.toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  test("onPageChange 模式：点击页码调用回调且不改 URL", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      wrap(
        "/",
        <Pagination
          page={1}
          pageSize={20}
          total={50}
          onPageChange={onChange}
        />,
      ),
    );
    await user.click(screen.getByRole("button", { name: "第 2 页" }));
    expect(onChange).toHaveBeenCalledWith(2);
    expect(screen.getByRole("button", { name: "第 1 页" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  test("onPageChange 模式：跳转输入也走回调", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      wrap(
        "/",
        <Pagination
          page={1}
          pageSize={20}
          total={200}
          onPageChange={onChange}
        />,
      ),
    );
    await user.type(screen.getByLabelText("跳转页码"), "7{Enter}");
    expect(onChange).toHaveBeenCalledWith(7);
  });
});
