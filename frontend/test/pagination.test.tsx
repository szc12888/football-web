import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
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
  test("renders pages with aria-current on active", () => {
    render(wrap("/?page=1", <Pagination page={1} pageSize={20} total={50} />));
    expect(
      screen.getByRole("navigation", { name: "分页" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "第 1 页" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("button", { name: "第 2 页" })).toBeInTheDocument();
  });

  test("clicking page 2 updates URL to ?page=2", async () => {
    const user = userEvent.setup();
    render(wrap("/?page=1", <Pagination page={1} pageSize={20} total={50} />));
    await user.click(screen.getByRole("button", { name: "第 2 页" }));
    expect(screen.getByRole("button", { name: "第 2 页" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });
});
