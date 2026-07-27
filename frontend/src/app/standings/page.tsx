"use client";

import { useEffect, useReducer, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { apiGet } from "@/lib/api.client";
import { focusRing } from "@/lib/focus-ring";
import type { StandingsRow } from "@/lib/types";
import { ErrorState } from "@/components/ErrorState";
import { EmptyState } from "@/components/EmptyState";
import { Skeleton } from "@/components/Skeleton";

function RankBadge({ rank }: { rank: number }) {
  if (rank <= 3) {
    return (
      <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-emerald-600 text-xs font-bold text-white shadow-sm">
        {rank}
      </span>
    );
  }
  return (
    <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-xs font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
      {rank}
    </span>
  );
}

function GoalDiff({ value }: { value: number }) {
  if (value > 0) {
    return (
      <span className="font-medium text-emerald-600 dark:text-emerald-400">
        +{value}
      </span>
    );
  }
  if (value < 0) {
    return (
      <span className="font-medium text-rose-600 dark:text-rose-400">
        {value}
      </span>
    );
  }
  return <span className="text-slate-400 dark:text-slate-500">0</span>;
}

type State =
  | { status: "loading" }
  | { status: "success"; data: StandingsRow[] }
  | { status: "error"; message: string };

type Action =
  | { type: "load" }
  | { type: "success"; data: StandingsRow[] }
  | { type: "error"; message: string };

function reducer(_state: State, action: Action): State {
  switch (action.type) {
    case "load":
      return { status: "loading" };
    case "success":
      return { status: "success", data: action.data };
    case "error":
      return { status: "error", message: action.message };
  }
}

export default function StandingsPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const tournamentId = searchParams.get("tournamentId") || "1";
  const stage = searchParams.get("stage") || "Group A";

  const [state, dispatch] = useReducer(reducer, { status: "loading" });
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    dispatch({ type: "load" });
    const url = `/api/standings?tournamentId=${tournamentId}&stage=${encodeURIComponent(stage)}`;
    apiGet<{ data: StandingsRow[] }>(url)
      .then((res) => {
        dispatch({ type: "success", data: res.data });
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.name === "AbortError") return;
        dispatch({ type: "error", message: "暂时无法加载积分榜" });
      });
    return () => controller.abort();
  }, [tournamentId, stage, retryCount]);

  function applyFilters(formData: FormData) {
    const tid = (formData.get("tid") as string) || "1";
    const stg = (formData.get("stage") as string) || "Group A";
    const next = new URLSearchParams(searchParams.toString());
    next.set("tournamentId", tid);
    next.set("stage", stg);
    router.push(`?${next.toString()}`);
  }

  function retry() {
    setRetryCount((c) => c + 1);
  }

  const inputClass =
    "w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm transition-colors focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/30 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white";

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="h-1 rounded-t-2xl bg-emerald-600" />
        <div className="px-4 pb-6 pt-6 sm:px-6 md:px-8 md:pb-8 md:pt-8">
          <form
            key={`${tournamentId}|${stage}`}
            action={applyFilters}
            className="mb-6 flex flex-wrap items-end gap-3"
          >
            <div className="min-w-0 flex-1">
              <label
                htmlFor="standings-tid"
                className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                赛事 ID
              </label>
              <input
                id="standings-tid"
                name="tid"
                type="number"
                min={1}
                defaultValue={tournamentId}
                className={inputClass}
              />
            </div>
            <div className="min-w-0 flex-1">
              <label
                htmlFor="standings-stage"
                className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                阶段
              </label>
              <input
                id="standings-stage"
                name="stage"
                type="text"
                defaultValue={stage}
                className={inputClass}
              />
            </div>
            <button
              type="submit"
              className={`rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100 ${focusRing}`}
            >
              查询
            </button>
          </form>

          {state.status === "loading" && (
            <div className="space-y-3">
              <Skeleton className="h-10 w-full" />
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          )}

          {state.status === "error" && (
            <ErrorState message={state.message} onRetry={retry} />
          )}

          {state.status === "success" && state.data.length === 0 && (
            <EmptyState message="暂无积分数据" />
          )}

          {state.status === "success" && state.data.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-emerald-600 text-white">
                    <th className="rounded-l-lg px-3 py-3 text-center font-semibold">
                      排名
                    </th>
                    <th className="px-3 py-3 text-left font-semibold">球队</th>
                    <th className="px-3 py-3 text-center font-semibold">场</th>
                    <th className="px-3 py-3 text-center font-semibold">胜</th>
                    <th className="px-3 py-3 text-center font-semibold">平</th>
                    <th className="px-3 py-3 text-center font-semibold">负</th>
                    <th className="px-3 py-3 text-center font-semibold">
                      进球
                    </th>
                    <th className="px-3 py-3 text-center font-semibold">
                      失球
                    </th>
                    <th className="px-3 py-3 text-center font-semibold">±</th>
                    <th className="rounded-r-lg px-3 py-3 text-center font-semibold">
                      积分
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {state.data.map((row, i) => (
                    <tr
                      key={row.teamId}
                      className={`transition-colors ${
                        i % 2 === 0
                          ? "bg-white dark:bg-slate-900"
                          : "bg-slate-50 dark:bg-slate-800/50"
                      }`}
                    >
                      <td className="px-3 py-3 text-center">
                        <RankBadge rank={row.rank} />
                      </td>
                      <td className="px-3 py-3">
                        <span className="font-medium text-slate-900 dark:text-white">
                          {row.teamName}
                        </span>
                        <span className="ml-1.5 text-xs text-slate-400 dark:text-slate-500">
                          ({row.teamShortName})
                        </span>
                      </td>
                      <td className="px-3 py-3 text-center tabular-nums text-slate-700 dark:text-slate-300">
                        {row.played}
                      </td>
                      <td className="px-3 py-3 text-center tabular-nums text-slate-700 dark:text-slate-300">
                        {row.won}
                      </td>
                      <td className="px-3 py-3 text-center tabular-nums text-slate-700 dark:text-slate-300">
                        {row.drawn}
                      </td>
                      <td className="px-3 py-3 text-center tabular-nums text-slate-700 dark:text-slate-300">
                        {row.lost}
                      </td>
                      <td className="px-3 py-3 text-center tabular-nums text-slate-700 dark:text-slate-300">
                        {row.goalsFor}
                      </td>
                      <td className="px-3 py-3 text-center tabular-nums text-slate-700 dark:text-slate-300">
                        {row.goalsAgainst}
                      </td>
                      <td className="px-3 py-3 text-center tabular-nums">
                        <GoalDiff value={row.goalDiff} />
                      </td>
                      <td className="px-3 py-3 text-center">
                        <span className="font-bold tabular-nums text-slate-900 dark:text-white">
                          {row.points}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
