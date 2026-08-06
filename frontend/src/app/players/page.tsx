"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import type { Pagination, PlayerSearchItem } from "@/lib/types";
import { ErrorState } from "@/components/ErrorState";
import { EmptyState } from "@/components/EmptyState";
import { Skeleton } from "@/components/Skeleton";
import { PhotoAvatar } from "@/components/PhotoAvatar";
import { focusRing } from "@/lib/focus-ring";

const PAGE_SIZE = 12;

type ListState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "success"; data: PlayerSearchItem[]; pagination: Pagination };

export default function PlayersPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pageRaw = Number(searchParams.get("page") ?? "1");
  const page = Number.isInteger(pageRaw) && pageRaw >= 1 ? pageRaw : 1;
  const keyword = searchParams.get("q") ?? "";
  const [state, setState] = useState<ListState>({ status: "loading" });
  const [retryCount, setRetryCount] = useState(0);
  const [searchInput, setSearchInput] = useState(keyword);
  const [searchTimer, setSearchTimer] = useState<ReturnType<
    typeof setTimeout
  > | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState({ status: "loading" });
    const qs = new URLSearchParams({
      page: String(page),
      pageSize: String(PAGE_SIZE),
    });
    if (keyword) qs.set("q", keyword);
    fetch(`/api/players?${qs.toString()}`, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error("加载失败");
        return res.json() as Promise<{
          data: PlayerSearchItem[];
          pagination: Pagination;
        }>;
      })
      .then((body) => {
        setState({
          status: "success",
          data: body.data,
          pagination: body.pagination,
        });
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.name === "AbortError") return;
        setState({ status: "error", message: "暂时无法加载球员列表" });
      });
    return () => controller.abort();
  }, [page, keyword, retryCount]);

  useEffect(() => {
    return () => {
      if (searchTimer) clearTimeout(searchTimer);
    };
  }, [searchTimer]);

  function onSearchChange(value: string) {
    setSearchInput(value);
    if (searchTimer) clearTimeout(searchTimer);
    setSearchTimer(
      setTimeout(() => {
        const params = new URLSearchParams(searchParams.toString());
        if (value) params.set("q", value);
        else params.delete("q");
        params.delete("page");
        router.push(`?${params.toString()}`);
      }, 300),
    );
  }

  function goToPage(n: number) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("page", String(n));
    router.push(`?${params.toString()}`);
  }

  return (
    <main className="mx-auto max-w-[1180px] px-6 py-10 sm:px-8">
      <header className="pb-7">
        <nav
          aria-label="面包屑"
          className="mb-3.5 flex items-center gap-2 text-[13px] text-slate-500 dark:text-slate-400"
        >
          <Link
            href="/"
            className={`hover:text-emerald-600 ${focusRing} rounded`}
          >
            首页
          </Link>
          <span aria-hidden="true" className="opacity-55">
            /
          </span>
          <span aria-current="page">球员</span>
        </nav>
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              球员
            </h1>
            <p className="mt-2 text-[15px] text-slate-500 dark:text-slate-400">
              {state.status === "success"
                ? keyword
                  ? `找到 ${state.pagination.total} 名球员`
                  : `共 ${state.pagination.total} 名球员`
                : "共 1259 名球员"}
            </p>
          </div>
          <div className="relative w-[260px]">
            <input
              type="search"
              value={searchInput}
              placeholder="搜索球员姓名，如 梅西"
              aria-label="搜索球员"
              onChange={(e) => onSearchChange(e.target.value)}
              className={`h-11 w-full rounded-full border border-slate-200 bg-white pl-11 pr-4 text-sm text-slate-900 placeholder-slate-400 transition-colors focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:placeholder-slate-500 ${focusRing}`}
            />
            <svg
              className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-slate-400"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="M21 21l-4.3-4.3" />
            </svg>
          </div>
        </div>
      </header>

      <section aria-live="polite" className="min-h-[380px]">
        {state.status === "loading" && (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
              <Skeleton key={i} className="h-[112px]" />
            ))}
          </div>
        )}
        {state.status === "error" && (
          <ErrorState
            message={state.message}
            onRetry={() => setRetryCount((c) => c + 1)}
          />
        )}
        {state.status === "success" && state.data.length === 0 && (
          <EmptyState message="暂无球员" />
        )}
        {state.status === "success" && state.data.length > 0 && (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {state.data.map((player) => (
              <Link
                key={player.id}
                href={`/players/${player.id}`}
                className={`group overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition-all hover:-translate-y-1 hover:border-emerald-600 hover:shadow-lg dark:border-slate-800 dark:bg-slate-900 ${focusRing}`}
              >
                <span
                  className="block h-1 bg-gradient-to-r from-emerald-400 via-emerald-600 to-emerald-700 opacity-95"
                  aria-hidden="true"
                />
                <div className="flex items-center gap-3.5 px-5 py-5">
                  <PhotoAvatar
                    name={player.name}
                    photoUrl={player.photoUrl}
                    size="md"
                  />
                  <div className="min-w-0 flex-1">
                    <span className="block truncate text-[17px] font-semibold text-slate-900 dark:text-white">
                      {player.name}
                    </span>
                    <div className="mt-0.5 space-y-0.5">
                      {player.summary.length === 0 ? (
                        <span className="block truncate text-[13px] text-slate-400 dark:text-slate-500">
                          暂无参赛记录
                        </span>
                      ) : (
                        <>
                          {player.summary.slice(0, 2).map((s) => (
                            <span
                              key={`${s.tournamentId}-${s.teamId}`}
                              className="block truncate text-[13px] tracking-wide text-slate-500 dark:text-slate-400"
                            >
                              {s.tournamentName}/{s.teamName} #{s.number}{" "}
                              {s.position}
                            </span>
                          ))}
                          {player.summary.length > 2 && (
                            <span className="block text-xs font-medium text-emerald-700 dark:text-emerald-400">
                              等 {player.summary.length - 2} 条
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {state.status === "success" && state.data.length > 0 && (
        <nav
          aria-label="分页"
          className="mt-9 mb-14 flex flex-wrap items-center justify-center gap-2"
        >
          {Array.from(
            {
              length: Math.max(
                1,
                Math.ceil(state.pagination.total / PAGE_SIZE),
              ),
            },
            (_, i) => i + 1,
          ).map((n) => (
            <button
              key={n}
              onClick={() => goToPage(n)}
              aria-label={`第 ${n} 页`}
              aria-current={n === page ? "page" : undefined}
              className={`inline-flex h-10 min-w-10 items-center justify-center rounded-full px-3 text-sm font-semibold transition-colors ${
                n === page
                  ? "bg-emerald-600 text-white shadow-sm"
                  : "border border-transparent bg-slate-100 text-slate-500 hover:border-emerald-600 hover:bg-emerald-600/10 hover:text-emerald-600 dark:bg-slate-800 dark:text-slate-400"
              } ${focusRing}`}
            >
              {n}
            </button>
          ))}
        </nav>
      )}
    </main>
  );
}
