"use client";

import { useEffect, useReducer, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { apiDelete } from "@/lib/api.client";
import type { FavoriteItem, FavoriteTarget, PagedFavorites } from "@/lib/types";
import { ErrorState } from "./ErrorState";
import { EmptyState } from "./EmptyState";
import { Skeleton } from "./Skeleton";
import { Pagination } from "./Pagination";
import { StatusBadge } from "./StatusBadge";
import { formatKickoffAt } from "@/lib/format";
import { focusRing } from "@/lib/focus-ring";

const PAGE_SIZE = 10;

type ListState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | {
      status: "success";
      data: FavoriteItem[];
      pagination: { page: number; pageSize: number; total: number };
    };

type Action =
  | { type: "load" }
  | { type: "error"; message: string }
  | {
      type: "success";
      data: FavoriteItem[];
      pagination: { page: number; pageSize: number; total: number };
    };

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

export function FavoritesSection() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const routerRef = useRef(router);
  const tab = (
    searchParams.get("tab") === "team" ? "team" : "match"
  ) as FavoriteTarget;
  const pageRaw = Number(searchParams.get("page") ?? "1");
  const page = Number.isInteger(pageRaw) && pageRaw >= 1 ? pageRaw : 1;
  const [state, dispatch] = useReducer(reducer, { status: "loading" });
  const [retryCount, setRetryCount] = useState(0);
  const [removeError, setRemoveError] = useState("");

  useEffect(() => {
    routerRef.current = router;
  }, [router]);

  useEffect(() => {
    const controller = new AbortController();
    dispatch({ type: "load" });
    fetch(`/api/me/favorites?type=${tab}&page=${page}&pageSize=${PAGE_SIZE}`, {
      signal: controller.signal,
    })
      .then((res) => {
        if (!res.ok) throw new Error("加载失败");
        return res.json() as Promise<PagedFavorites>;
      })
      .then((body) => {
        if (body.data.length === 0 && page > 1) {
          routerRef.current.push(`?tab=${tab}&page=${page - 1}`);
          return;
        }
        dispatch({
          type: "success",
          data: body.data,
          pagination: body.pagination,
        });
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.name === "AbortError") return;
        dispatch({
          type: "error",
          message: err instanceof Error ? err.message : "加载失败",
        });
      });
    return () => controller.abort();
  }, [tab, page, retryCount]);

  function switchTab(next: FavoriteTarget) {
    if (next === tab) return;
    router.push(`?tab=${next}&page=1`);
  }

  async function handleRemove(item: FavoriteItem) {
    setRemoveError("");
    try {
      await apiDelete(`/api/me/favorites/${item.targetType}/${item.targetId}`);
      if (state.status === "success" && state.data.length === 1 && page > 1) {
        router.push(`?tab=${tab}&page=${page - 1}`);
      } else {
        setRetryCount((c) => c + 1);
      }
    } catch {
      setRemoveError("取消收藏失败，请重试");
    }
  }

  const tabClass = (active: boolean) =>
    `h-8 rounded-full px-5 text-sm font-semibold transition-colors ${active ? "border border-transparent bg-emerald-600 text-white" : "border border-transparent bg-slate-100 text-slate-500 hover:border-slate-200 hover:text-slate-900 dark:bg-slate-800 dark:text-slate-400 dark:hover:border-slate-600 dark:hover:text-slate-200"} ${focusRing}`;

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition-colors dark:border-slate-800 dark:bg-slate-900">
      <div className="h-1 bg-emerald-600" />
      <div className="px-6 pb-6 pt-6">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          我的收藏
        </h2>
        <div className="mt-4 flex gap-2.5" role="tablist" aria-label="收藏类型">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "match"}
            onClick={() => switchTab("match")}
            className={tabClass(tab === "match")}
          >
            比赛
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "team"}
            onClick={() => switchTab("team")}
            className={tabClass(tab === "team")}
          >
            球队
          </button>
        </div>

        <div className="mt-5">
          {state.status === "loading" && (
            <div className="grid gap-2.5">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-14" />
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
            <EmptyState message="暂无收藏" />
          )}
          {state.status === "success" && state.data.length > 0 && (
            <>
              <ul className="grid gap-2.5">
                {state.data.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5 transition-colors hover:border-emerald-600 dark:border-slate-800 dark:bg-slate-800"
                  >
                    {item.targetType === "match" && item.match ? (
                      <Link
                        href={`/matches/${item.match.id}`}
                        className={`min-w-0 flex-1 ${focusRing} rounded`}
                      >
                        <span className="block truncate font-semibold text-slate-900 dark:text-white">
                          {item.match.homeScore !== null &&
                          item.match.awayScore !== null ? (
                            <>
                              {item.match.homeScore} : {item.match.awayScore}
                              {item.match.penaltyHomeScore != null &&
                              item.match.penaltyAwayScore != null ? (
                                <span className="text-xs font-medium text-slate-400 dark:text-slate-500">
                                  {" "}
                                  （点球 {item.match.penaltyHomeScore}-
                                  {item.match.penaltyAwayScore}）
                                </span>
                              ) : null}
                              {item.match.stage ? ` · ${item.match.stage}` : ""}
                            </>
                          ) : (
                            <>
                              vs
                              {item.match.stage ? ` · ${item.match.stage}` : ""}
                            </>
                          )}
                        </span>
                        <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
                          {formatKickoffAt(item.match.kickoffAt)}
                        </span>
                      </Link>
                    ) : item.team ? (
                      <Link
                        href={`/teams/${item.team.id}`}
                        className={`min-w-0 flex-1 ${focusRing} rounded`}
                      >
                        <span className="block truncate font-semibold text-slate-900 dark:text-white">
                          {item.team.name}
                        </span>
                        <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
                          简称 {item.team.shortName}
                        </span>
                      </Link>
                    ) : null}
                    <div className="flex flex-none items-center gap-3">
                      {item.match && (
                        <StatusBadge
                          status={item.match.status}
                          kickoffAt={item.match.kickoffAt}
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => handleRemove(item)}
                        className={`rounded-lg px-2 py-1.5 text-[13px] font-semibold text-rose-600 transition-colors hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/30 ${focusRing}`}
                      >
                        取消
                      </button>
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
          {removeError && (
            <p
              role="alert"
              className="mt-3 text-sm font-medium text-rose-600 dark:text-rose-400"
            >
              {removeError}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
