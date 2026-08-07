"use client";

import { useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { focusRing } from "@/lib/focus-ring";

const WINDOW = 2;
const STEP = 5;

export function Pagination({
  page,
  pageSize,
  total,
  onPageChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPageChange?: (n: number) => void;
}) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const urlPage = Number(searchParams.get("page"));
  const activePage =
    Number.isFinite(urlPage) && urlPage > 0 && urlPage <= totalPages
      ? urlPage
      : page;
  const [jumpInput, setJumpInput] = useState("");

  const pages = (() => {
    if (totalPages <= WINDOW * 2 + 1) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const start = Math.max(
      1,
      Math.min(activePage - WINDOW, totalPages - WINDOW * 2),
    );
    return Array.from({ length: WINDOW * 2 + 1 }, (_, i) => start + i);
  })();

  function goTo(n: number) {
    if (onPageChange) {
      onPageChange(n);
      return;
    }
    const params = new URLSearchParams(searchParams.toString());
    params.set("page", String(n));
    router.push(`?${params.toString()}`);
  }

  function handleJump(e: React.FormEvent) {
    e.preventDefault();
    const n = Number(jumpInput);
    if (Number.isInteger(n) && n >= 1 && n <= totalPages) goTo(n);
    setJumpInput("");
  }

  const pageBtn = (n: number) => (
    <button
      key={n}
      type="button"
      onClick={() => goTo(n)}
      aria-label={`第 ${n} 页`}
      aria-current={n === activePage ? "page" : undefined}
      className={`inline-flex h-9 min-w-9 items-center justify-center rounded-full px-2.5 text-sm font-semibold transition-colors ${
        n === activePage
          ? "bg-emerald-600 text-white shadow-sm"
          : "bg-slate-100 text-slate-600 hover:bg-emerald-600/10 dark:bg-slate-800 dark:text-slate-300"
      } ${focusRing}`}
    >
      {n}
    </button>
  );

  const stepBtn = (
    ariaLabel: string,
    label: string,
    onClick: () => void,
    disabled: boolean,
  ) => (
    <button
      key={ariaLabel}
      type="button"
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={onClick}
      className={`rounded-full border border-slate-200 px-2.5 py-1.5 text-sm font-semibold text-slate-500 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 ${focusRing}`}
    >
      {label}
    </button>
  );

  return (
    <nav
      aria-label="分页"
      className="mt-6 flex flex-wrap items-center justify-center gap-2"
    >
      {stepBtn(
        "向前 5 页",
        "<<",
        () => goTo(Math.max(1, activePage - STEP)),
        activePage <= 1,
      )}
      {pages.map(pageBtn)}
      {stepBtn(
        "向后 5 页",
        ">>",
        () => goTo(Math.min(totalPages, activePage + STEP)),
        activePage >= totalPages,
      )}
      <form onSubmit={handleJump} className="flex items-center gap-1.5">
        <input
          type="number"
          min={1}
          max={totalPages}
          value={jumpInput}
          onChange={(e) => setJumpInput(e.target.value)}
          aria-label="跳转页码"
          placeholder={String(activePage)}
          className="h-9 w-16 rounded-full border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none transition-colors placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-500"
        />
        <button
          type="submit"
          className={`rounded-full bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100 ${focusRing}`}
        >
          跳转
        </button>
      </form>
    </nav>
  );
}
