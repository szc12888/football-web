"use client";

import { useEffect, useReducer, useState } from "react";
import type { PredictionStats as Stats } from "@/lib/types";
import { ErrorState } from "./ErrorState";
import { Skeleton } from "./Skeleton";

type StatsState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "success"; stats: Stats };

type StatsAction =
  | { type: "load" }
  | { type: "error"; message: string }
  | { type: "success"; stats: Stats };

function reducer(state: StatsState, action: StatsAction): StatsState {
  switch (action.type) {
    case "load":
      return { status: "loading" };
    case "error":
      return { status: "error", message: action.message };
    case "success":
      return { status: "success", stats: action.stats };
  }
}

/** 统计卡片配置（可扩展数组）：新增卡片只需加一项 */
const CARDS: Array<{
  key: string;
  label: string;
  value: (s: Stats) => number;
  color: string;
}> = [
  {
    key: "total",
    label: "总预测",
    value: (s) => s.total,
    color: "text-slate-900 dark:text-white",
  },
  {
    key: "hit",
    label: "命中",
    value: (s) => s.hit,
    color: "text-emerald-600 dark:text-emerald-400",
  },
  {
    key: "miss",
    label: "未中",
    value: (s) => s.miss,
    color: "text-rose-600 dark:text-rose-400",
  },
  {
    key: "pending",
    label: "待定",
    value: (s) => s.pending,
    color: "text-amber-600 dark:text-amber-400",
  },
];

export function PredictionStats() {
  const [state, dispatch] = useReducer(reducer, { status: "loading" });
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    dispatch({ type: "load" });
    fetch("/api/me/predictions/stats", { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error("加载失败");
        return res.json() as Promise<{ data: Stats }>;
      })
      .then((body) => dispatch({ type: "success", stats: body.data }))
      .catch((err: unknown) => {
        if (err instanceof Error && err.name === "AbortError") return;
        dispatch({ type: "error", message: "暂时无法加载竞猜统计" });
      });
    return () => controller.abort();
  }, [retryCount]);

  return (
    <div aria-label="竞猜统计">
      {state.status === "loading" && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      )}
      {state.status === "error" && (
        <ErrorState
          message={state.message}
          onRetry={() => setRetryCount((c) => c + 1)}
        />
      )}
      {state.status === "success" && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {CARDS.map((c) => (
            <div
              key={c.key}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-colors dark:border-slate-800 dark:bg-slate-900"
            >
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {c.label}
              </p>
              <p
                className={`mt-1.5 text-2xl font-bold tabular-nums ${c.color}`}
              >
                {c.value(state.stats)}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
