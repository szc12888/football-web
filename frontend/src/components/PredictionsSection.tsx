"use client";

import { useEffect, useReducer, useState } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import type {
  Pagination as PaginationInfo,
  PredictionItem,
  PredictionResultValue,
} from "@/lib/types";
import { ErrorState } from "./ErrorState";
import { EmptyState } from "./EmptyState";
import { Skeleton } from "./Skeleton";
import { Pagination } from "./Pagination";
import { formatKickoffAt } from "@/lib/format";
import { getEffectiveStatus } from "@/lib/effective-status";
import { focusRing } from "@/lib/focus-ring";

const PAGE_SIZE = 10;

type ListState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "success"; data: PredictionItem[]; pagination: PaginationInfo };

type Action =
  | { type: "load" }
  | { type: "error"; message: string }
  | { type: "success"; data: PredictionItem[]; pagination: PaginationInfo };

function reducer(state: ListState, action: Action): ListState {
  switch (action.type) {
    case "load":
      return { status: "loading" };
    case "error":
      return { status: "error", message: action.message };
    case "success":
      return {
        status: "success",
        data: action.data,
        pagination: action.pagination,
      };
  }
}

const TABS: Array<{ key: string; label: string }> = [
  { key: "", label: "全部" },
  { key: "hit", label: "命中" },
  { key: "miss", label: "未中" },
  { key: "pending", label: "待定" },
];

export function PredictionsSection() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const resultRaw = searchParams.get("result");
  const result =
    resultRaw === "hit" || resultRaw === "miss" || resultRaw === "pending"
      ? (resultRaw as PredictionResultValue)
      : undefined;
  const pageRaw = Number(searchParams.get("page") ?? "1");
  const page = Number.isInteger(pageRaw) && pageRaw >= 1 ? pageRaw : 1;
  const [state, dispatch] = useReducer(reducer, { status: "loading" });
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    dispatch({ type: "load" });
    const qs = new URLSearchParams({
      page: String(page),
      pageSize: String(PAGE_SIZE),
    });
    if (result) qs.set("result", result);
    fetch(`/api/me/predictions?${qs.toString()}`, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error("加载失败");
        return res.json() as Promise<{
          data: PredictionItem[];
          pagination: PaginationInfo;
        }>;
      })
      .then((body) => {
        dispatch({
          type: "success",
          data: body.data,
          pagination: body.pagination,
        });
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.name === "AbortError") return;
        dispatch({ type: "error", message: "暂时无法加载预测列表" });
      });
    return () => controller.abort();
  }, [page, result, retryCount]);

  function switchTab(key: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (key) params.set("result", key);
    else params.delete("result");
    params.delete("page");
    router.push(`?${params.toString()}`);
  }

  const tabClass = (active: boolean) =>
    `h-8 rounded-full px-5 text-sm font-semibold transition-colors ${
      active
        ? "border border-transparent bg-emerald-600 text-white"
        : "border border-transparent bg-slate-100 text-slate-500 hover:border-slate-200 hover:text-slate-900 dark:bg-slate-800 dark:text-slate-400 dark:hover:border-slate-600 dark:hover:text-slate-200"
    } ${focusRing}`;

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition-colors dark:border-slate-800 dark:bg-slate-900">
      <div className="h-1 bg-emerald-600" />
      <div className="px-6 pb-6 pt-6">
        <div className="flex items-baseline justify-between">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            我的预测
          </h2>
          <span className="text-xs text-slate-400 dark:text-slate-500">
            按预测时间排序
          </span>
        </div>
        <div className="mt-4 flex gap-2.5" role="tablist" aria-label="预测结果">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={(result ?? "") === t.key}
              onClick={() => switchTab(t.key)}
              className={tabClass((result ?? "") === t.key)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="mt-5">
          {state.status === "loading" && (
            <div className="grid gap-2.5">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-16" />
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
            <EmptyState message="暂无预测" />
          )}
          {state.status === "success" && state.data.length > 0 && (
            <>
              <ul className="grid gap-2.5">
                {state.data.map((p) => (
                  <li
                    key={p.id}
                    className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5 transition-colors hover:border-emerald-600 dark:border-slate-800 dark:bg-slate-800"
                  >
                    <Link
                      href={`/matches/${p.matchId}`}
                      className={`min-w-0 flex-1 ${focusRing} rounded`}
                    >
                      <span className="block truncate font-semibold text-slate-900 dark:text-white">
                        {p.homeTeam.name} vs {p.awayTeam.name}
                      </span>
                      <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
                        {formatKickoffAt(p.match.kickoffAt)}
                      </span>
                    </Link>
                    <div className="flex flex-none items-center gap-2">
                      <span className="text-sm font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                        {p.homeScore} : {p.awayScore}
                      </span>
                      <span aria-hidden="true" className="text-slate-400">
                        →
                      </span>
                      <span className="text-sm font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                        {p.match.homeScore !== null &&
                        p.match.awayScore !== null
                          ? `${p.match.homeScore} : ${p.match.awayScore}`
                          : "vs"}
                        {p.match.penaltyHomeScore != null &&
                          p.match.penaltyAwayScore != null && (
                            <span className="ml-1 text-xs text-slate-400 dark:text-slate-500">
                              （点球 {p.match.penaltyHomeScore}-
                              {p.match.penaltyAwayScore}）
                            </span>
                          )}
                      </span>
                    </div>
                    <div className="flex flex-none flex-wrap items-center gap-1.5">
                      {p.result === "hit" && (
                        <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-xs font-semibold text-white">
                          命中
                        </span>
                      )}
                      {p.result === "miss" && (
                        <span className="rounded-full bg-rose-600 px-2.5 py-0.5 text-xs font-semibold text-white">
                          未中
                        </span>
                      )}
                      {p.result === "pending" && (
                        <>
                          <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                            待定
                          </span>
                          {getEffectiveStatus(p.match) === "scheduled" ? (
                            <span className="rounded-full border border-slate-300 px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:border-slate-600 dark:text-slate-400">
                              未开始
                            </span>
                          ) : (
                            <span className="rounded-full border border-rose-300 px-2 py-0.5 text-[11px] font-medium text-rose-600 dark:border-rose-500/50 dark:text-rose-400">
                              进行中
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              <Pagination
                page={state.pagination.page}
                pageSize={state.pagination.pageSize}
                total={state.pagination.total}
              />
            </>
          )}
        </div>
      </div>
    </section>
  );
}
