"use client";

import { useSearchParams, useRouter } from "next/navigation";
import { focusRing } from "@/lib/focus-ring";

export function Pagination({
  page,
  pageSize,
  total,
}: {
  page: number;
  pageSize: number;
  total: number;
}) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const urlPage = Number(searchParams.get("page"));
  const activePage =
    Number.isFinite(urlPage) && urlPage > 0 && urlPage <= totalPages
      ? urlPage
      : page;

  function goTo(n: number) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("page", String(n));
    router.push(`?${params.toString()}`);
  }

  return (
    <nav aria-label="分页" className="mt-6 flex gap-2">
      {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
        <button
          key={n}
          onClick={() => goTo(n)}
          aria-label={`第 ${n} 页`}
          aria-current={n === activePage ? "page" : undefined}
          className={`rounded-full px-3 py-1 text-sm ${
            n === activePage
              ? "bg-blue-700 text-white dark:bg-emerald-600"
              : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
          } ${focusRing}`}
        >
          {n}
        </button>
      ))}
    </nav>
  );
}
