"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import type { Pagination, Team } from "@/lib/types";
import { ErrorState } from "@/components/ErrorState";
import { EmptyState } from "@/components/EmptyState";
import { Skeleton } from "@/components/Skeleton";
import { focusRing } from "@/lib/focus-ring";

const PAGE_SIZE = 12;

const EMERALD_GRADIENT =
  "linear-gradient(135deg, #34D399 0%, #1B8C3E 70%, #167030 100%)";
const MUTED_GRADIENTS = [
  "linear-gradient(135deg, #94A3B8 0%, #64748B 100%)",
  "linear-gradient(135deg, #A8A29E 0%, #78716C 100%)",
  "linear-gradient(135deg, #8E9BB0 0%, #5F6F87 100%)",
  "linear-gradient(135deg, #9CA3AF 0%, #6B7280 100%)",
  "linear-gradient(135deg, #7E93A8 0%, #55708C 100%)",
  "linear-gradient(135deg, #8AA08A 0%, #5E7A5F 100%)",
];

function crestStyle(globalIndex: number): string {
  if (globalIndex < 8) return EMERALD_GRADIENT;
  return MUTED_GRADIENTS[(globalIndex - 8) % MUTED_GRADIENTS.length];
}

type ListState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "success"; data: Team[]; pagination: Pagination };

export default function TeamsPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pageRaw = Number(searchParams.get("page") ?? "1");
  const page = Number.isInteger(pageRaw) && pageRaw >= 1 ? pageRaw : 1;
  const keyword = searchParams.get("q") ?? "";
  const tournamentIdRaw = searchParams.get("tournamentId");
  const tournamentIdNum = Number(tournamentIdRaw);
  const tournamentId =
    tournamentIdRaw && Number.isInteger(tournamentIdNum) && tournamentIdNum >= 1
      ? tournamentIdRaw
      : undefined;
  const [state, setState] = useState<ListState>({ status: "loading" });
  const [retryCount, setRetryCount] = useState(0);
  const [searchInput, setSearchInput] = useState(keyword);
  const [searchTimer, setSearchTimer] = useState<ReturnType<
    typeof setTimeout
  > | null>(null);
  const [tournaments, setTournaments] = useState<
    Array<{
      id: number;
      name: string;
      year: string;
    }>
  >([]);
  const tournamentName =
    tournaments.find((t) => String(t.id) === tournamentId)?.name ?? "";

  useEffect(() => {
    fetch("/api/tournaments")
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          b: { data: Array<{ id: number; name: string; year: string }> } | null,
        ) => {
          if (b) setTournaments(b.data);
        },
      )
      .catch(() => {});
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState({ status: "loading" });
    const qs = new URLSearchParams({
      page: String(page),
      pageSize: String(PAGE_SIZE),
    });
    if (keyword) qs.set("q", keyword);
    const endpoint = tournamentId
      ? `/api/tournaments/${tournamentId}/teams?${qs.toString()}`
      : `/api/teams?${qs.toString()}`;
    fetch(endpoint, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error("加载失败");
        return res.json() as Promise<{
          data: Team[];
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
        setState({ status: "error", message: "暂时无法加载球队列表" });
      });
    return () => controller.abort();
  }, [page, keyword, tournamentId, retryCount]);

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
      }, 200),
    );
  }

  function onTournamentChange(value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value) params.set("tournamentId", value);
    else params.delete("tournamentId");
    params.delete("page");
    router.push(`?${params.toString()}`);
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
          <span aria-current="page">球队</span>
        </nav>
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              球队
            </h1>
            <p className="mt-2 text-[15px] text-slate-500 dark:text-slate-400">
              {state.status === "success"
                ? keyword
                  ? `找到 ${state.pagination.total} 支球队`
                  : tournamentId
                    ? `${tournamentName} · 共 ${state.pagination.total} 支球队`
                    : `共 ${state.pagination.total} 支球队`
                : "共 52 支球队"}
            </p>
          </div>
          <div className="flex flex-none flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="tournamentFilter"
                className="text-xs text-slate-500 dark:text-slate-400"
              >
                选择赛事
              </label>
              <div className="relative">
                <select
                  id="tournamentFilter"
                  aria-label="选择赛事"
                  value={tournamentId ?? ""}
                  onChange={(e) => onTournamentChange(e.target.value)}
                  className={`h-11 appearance-none rounded-full border border-slate-200 bg-white pl-4 pr-10 text-sm text-slate-900 transition-colors focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 dark:border-slate-700 dark:bg-slate-900 dark:text-white ${focusRing}`}
                >
                  <option value="">全部赛事</option>
                  {tournaments.map((t) => (
                    <option key={t.id} value={String(t.id)}>
                      {t.name} · {t.year}
                    </option>
                  ))}
                </select>
                <svg
                  className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </div>
            </div>
            <div className="relative w-[240px]">
              <input
                type="search"
                value={searchInput}
                placeholder="搜索球队名称或简称，如 巴西 / BRA"
                aria-label="搜索球队"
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
        </div>
      </header>

      <section aria-live="polite" className="min-h-[380px]">
        {state.status === "loading" && (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
              <Skeleton key={i} className="h-[104px]" />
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
          <EmptyState message="暂无球队" />
        )}
        {state.status === "success" && state.data.length > 0 && (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {state.data.map((team) => (
              <Link
                key={team.id}
                href={`/teams/${team.id}`}
                className={`group overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition-all hover:-translate-y-1 hover:border-emerald-600 hover:shadow-lg dark:border-slate-800 dark:bg-slate-900 ${focusRing}`}
              >
                <span
                  className="block h-1 bg-gradient-to-r from-emerald-400 via-emerald-600 to-emerald-700 opacity-95"
                  aria-hidden="true"
                />
                <div className="flex items-center gap-3.5 px-5 py-5">
                  <span
                    className="flex h-[52px] w-[52px] flex-none items-center justify-center rounded-full text-[22px] font-semibold text-white shadow-[inset_0_-2px_6px_rgba(0,0,0,0.14)] select-none"
                    style={{ background: crestStyle(team.id - 1) }}
                    aria-hidden="true"
                  >
                    {team.name.charAt(0)}
                  </span>
                  <div className="min-w-0">
                    <span className="block truncate text-[17px] font-semibold text-slate-900 dark:text-white">
                      {team.name}
                    </span>
                    <span className="mt-0.5 block text-[13px] tracking-wide text-slate-500 tabular-nums dark:text-slate-400">
                      {team.shortName}
                    </span>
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
