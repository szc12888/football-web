"use client";

/**
 * 错误承接边界：
 * - 网络/non-2xx 响应 → 本组件 try/catch 捕获 → 渲染 <ErrorState> + role="alert" + 重试按钮（AC-20）
 * - 渲染期 throw → 冒泡至父级 app/error.tsx
 * - 404 实体不存在 → 不在本组件处理；由父 RSC 调 notFound()
 * - 空结果（200 data:[]）→ 渲染 <EmptyState>
 * - 重试按钮通过 retryCount 触发 useEffect 重发（不复位筛选状态）
 * - AbortError 显式判断 err.name === 'AbortError' 后 return
 */
import { useEffect, useReducer, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { apiGet } from "@/lib/api.client";
import type { Match, MatchListResponse, MatchStatus, Team } from "@/lib/types";
import { MatchStatusFilter } from "./MatchStatusFilter";
import { MatchCard } from "./MatchCard";
import { Pagination } from "./Pagination";
import { ErrorState } from "./ErrorState";
import { EmptyState } from "./EmptyState";
import { Skeleton } from "./Skeleton";
import { focusRing } from "@/lib/focus-ring";

type State =
  | { status: "loading" }
  | {
      status: "success";
      data: Match[];
      pagination: { page: number; pageSize: number; total: number };
      teams: Record<number, Team>;
    }
  | { status: "error"; message: string };

type Action =
  | { type: "load" }
  | {
      type: "success";
      data: Match[];
      pagination: { page: number; pageSize: number; total: number };
      teams: Record<number, Team>;
    }
  | { type: "error"; message: string };

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "load":
      return { status: "loading" };
    case "success":
      return { status: "success", ...action };
    case "error":
      return { status: "error", message: action.message };
  }
}

export function MatchListSection({
  tournamentId,
  teamId,
}: {
  tournamentId?: string;
  teamId?: string;
}) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const status =
    (searchParams.get("status") as MatchStatus | null) ?? undefined;
  const stage = searchParams.get("stage") ?? undefined;
  const page = Number(searchParams.get("page") ?? "1");
  const [state, dispatch] = useReducer(reducer, { status: "loading" });
  const [retryCount, setRetryCount] = useState(0);
  const [stages, setStages] = useState<string[]>([]);

  useEffect(() => {
    if (!tournamentId) return;
    fetch(`/api/tournaments/stages?tournamentId=${tournamentId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((b: { data: string[] } | null) => {
        if (b) setStages(b.data);
      })
      .catch(() => {});
  }, [tournamentId]);

  const params = new URLSearchParams();
  if (tournamentId) params.set("tournamentId", tournamentId);
  if (teamId) params.set("teamId", teamId);
  if (status) params.set("status", status);
  if (stage) params.set("stage", stage);
  params.set("page", String(page));
  const url = `/api/matches?${params.toString()}`;

  useEffect(() => {
    const controller = new AbortController();
    dispatch({ type: "load" });
    apiGet<MatchListResponse>(url)
      .then(async (res) => {
        const teamIds = new Set<number>();
        for (const m of res.data) {
          teamIds.add(m.homeTeamId);
          teamIds.add(m.awayTeamId);
        }
        const teams: Record<number, Team> = {};
        await Promise.all(
          [...teamIds].map(async (id) => {
            const t = await apiGet<{ data: Team }>(`/api/teams/${id}`);
            teams[id] = t.data;
          }),
        );
        dispatch({
          type: "success",
          data: res.data,
          pagination: res.pagination,
          teams,
        });
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.name === "AbortError") return;
        dispatch({ type: "error", message: "暂时无法加载比赛列表" });
      });
    return () => controller.abort();
  }, [url, retryCount]);

  function onFilterChange(s: MatchStatus | undefined) {
    const next = new URLSearchParams(searchParams.toString());
    if (s) next.set("status", s);
    else next.delete("status");
    next.set("page", "1");
    router.push(`?${next.toString()}`);
  }

  function onStageChange(s: string) {
    const next = new URLSearchParams(searchParams.toString());
    if (s) next.set("stage", s);
    else next.delete("stage");
    next.set("page", "1");
    router.push(`?${next.toString()}`);
  }

  function retry() {
    setRetryCount((c) => c + 1);
  }

  const filters = (
    <div className="flex flex-wrap items-end gap-4">
      <MatchStatusFilter current={status} onChange={onFilterChange} />
      {tournamentId && stages.length > 0 && (
        <label className="flex flex-col gap-1">
          <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">
            阶段
          </span>
          <select
            value={stage ?? ""}
            onChange={(e) => onStageChange(e.target.value)}
            className={`rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 ${focusRing}`}
          >
            <option value="">全部阶段</option>
            {stages.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );

  if (state.status === "loading") {
    return (
      <div>
        {filters}
        <div className="mt-4 grid gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-20" />
          ))}
        </div>
      </div>
    );
  }
  if (state.status === "error") {
    return (
      <div>
        {filters}
        <div className="mt-4">
          <ErrorState message={state.message} onRetry={retry} />
        </div>
      </div>
    );
  }
  if (state.data.length === 0) {
    return (
      <div>
        {filters}
        <div className="mt-4">
          <EmptyState message="无匹配比赛" />
        </div>
      </div>
    );
  }
  return (
    <div>
      {filters}
      <ul className="mt-4 grid gap-3">
        {state.data.map((m) => (
          <MatchCard
            key={m.id}
            match={m}
            homeTeam={state.teams[m.homeTeamId]}
            awayTeam={state.teams[m.awayTeamId]}
          />
        ))}
      </ul>
      <Pagination
        page={state.pagination.page}
        pageSize={state.pagination.pageSize}
        total={state.pagination.total}
      />
    </div>
  );
}
