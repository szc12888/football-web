"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useUser } from "@/lib/auth-context";
import { apiPatch } from "@/lib/api.client";
import { ApiError } from "@/lib/api-error";
import type { Match, MatchStatus, Pagination, Team } from "@/lib/types";
import { ErrorState } from "@/components/ErrorState";
import { LineupEditor } from "@/components/LineupEditor";
import { CreateMatchModal } from "@/components/CreateMatchModal";
import { TournamentFormModal } from "@/components/TournamentFormModal";
import { ManageTeamsModal } from "@/components/ManageTeamsModal";
import { focusRing } from "@/lib/focus-ring";

const STATUS_LABELS: Record<MatchStatus, string> = {
  scheduled: "未开始",
  in_progress: "进行中",
  finished: "已结束",
};
const STATUS_OPTIONS: MatchStatus[] = ["scheduled", "in_progress", "finished"];
const FILTERS = [
  { k: "", v: "全部" },
  ...STATUS_OPTIONS.map((s) => ({ k: s, v: STATUS_LABELS[s] })),
];

const cardClass =
  "overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition-all hover:shadow-md hover:-translate-y-px cursor-pointer dark:border-slate-800 dark:bg-slate-900";
const badgeClass = (s: MatchStatus) => {
  const m: Record<string, string> = {
    scheduled:
      "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
    in_progress:
      "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400",
    finished:
      "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400",
  };
  return `text-xs font-semibold px-2.5 py-1 rounded-full ${m[s]}`;
};

export default function AdminMatchesPage() {
  const router = useRouter();
  const { user, loading: userLoading } = useUser();

  const [matches, setMatches] = useState<Match[]>([]);
  const [teams, setTeams] = useState<Map<number, string>>(new Map());
  const [pagination, setPagination] = useState<Pagination>({
    page: 1,
    pageSize: 20,
    total: 0,
  });
  const [filter, setFilter] = useState("");
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState("");

  const [editing, setEditing] = useState<Match | null>(null);
  const [lineupMatch, setLineupMatch] = useState<Match | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [createTournamentOpen, setCreateTournamentOpen] = useState(false);
  const [manageTeamsOpen, setManageTeamsOpen] = useState(false);
  const [editStatus, setEditStatus] = useState<MatchStatus>("scheduled");
  const [editHome, setEditHome] = useState("");
  const [editAway, setEditAway] = useState("");
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [toast, setToast] = useState<{
    msg: string;
    type: "success" | "error";
  } | null>(null);

  useEffect(() => {
    if (!userLoading && (!user || user.role !== "admin")) router.push("/");
  }, [user, userLoading, router]);

  const fetchTeams = useCallback(async (ids: Set<number>) => {
    const map = new Map<number, string>();
    await Promise.all(
      [...ids].map(async (id) => {
        try {
          const r = await fetch(`/api/teams/${id}`);
          if (r.ok) {
            const b = (await r.json()) as { data: Team };
            map.set(id, b.data.shortName);
          }
        } catch {}
      }),
    );
    return map;
  }, []);

  const fetchMatches = useCallback(
    async (page: number, status: string) => {
      setListLoading(true);
      setListError("");
      try {
        const params = new URLSearchParams({
          page: String(page),
          pageSize: "20",
        });
        if (status) params.set("status", status);
        const res = await fetch(`/api/matches?${params}`);
        if (!res.ok) throw new Error();
        const body = (await res.json()) as {
          data: Match[];
          pagination: Pagination;
        };
        setMatches(body.data);
        setPagination(body.pagination);
        const ids = new Set<number>();
        body.data.forEach((m) => {
          ids.add(m.homeTeamId);
          ids.add(m.awayTeamId);
        });
        setTeams(await fetchTeams(ids));
      } catch {
        setListError("加载比赛列表失败");
      } finally {
        setListLoading(false);
      }
    },
    [fetchTeams],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchMatches(1, filter);
  }, [filter, fetchMatches]);

  const openEdit = (m: Match) => {
    setEditing(m);
    setEditStatus(m.status);
    setEditHome(m.homeScore !== null ? String(m.homeScore) : "");
    setEditAway(m.awayScore !== null ? String(m.awayScore) : "");
  };

  const removeMatch = async (m: Match) => {
    if (
      !window.confirm(
        `删除比赛 #${m.id}（${tname(m.homeTeamId)} vs ${tname(m.awayTeamId)}）？\n将同时清除该场比赛的首发、预测、评论与留痕，不影响球队和球员。`,
      )
    )
      return;
    try {
      const res = await fetch(`/api/admin/matches/${m.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: { message?: string } | null;
        } | null;
        showToast(body?.error?.message || "删除失败，请重试", "error");
        return;
      }
      showToast("比赛已删除", "success");
      fetchMatches(pagination.page, filter);
    } catch {
      showToast("网络错误，请重试", "error");
    }
  };

  const showToast = (msg: string, type: "success" | "error") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 2600);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editHome === "" || editAway === "") {
      showToast("请输入完整的比分", "error");
      return;
    }
    const hs = Number(editHome);
    const as = Number(editAway);
    if (
      !Number.isInteger(hs) ||
      !Number.isInteger(as) ||
      hs < 0 ||
      as < 0 ||
      hs > 99 ||
      as > 99
    ) {
      showToast("比分需为 0–99 整数", "error");
      return;
    }
    setEditSubmitting(true);
    try {
      await apiPatch(`/api/admin/matches/${editing!.id}`, {
        status: editStatus,
        homeScore: hs,
        awayScore: as,
      });
      showToast("比赛结果已保存", "success");
      setEditing(null);
      fetchMatches(pagination.page, filter);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "网络错误", "error");
    } finally {
      setEditSubmitting(false);
    }
  };

  if (userLoading)
    return (
      <div className="flex min-h-[calc(100vh-57px)] items-center justify-center">
        <div className="h-8 w-32 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
      </div>
    );
  if (!user || user.role !== "admin") return null;

  const tname = (id: number) => teams.get(id) ?? `#${id}`;
  const totalPages = Math.max(
    1,
    Math.ceil(pagination.total / pagination.pageSize),
  );

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:py-14">
      <header className="mb-6 flex flex-wrap items-center gap-3">
        <div className="h-2 w-2 rounded-full bg-emerald-600" />
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          比赛结果录入
        </h1>
        <span className="ml-auto text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          共 {pagination.total} 场比赛
        </span>
        <button
          onClick={() => setCreateTournamentOpen(true)}
          className={`rounded-full bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 ${focusRing}`}
        >
          新建赛事
        </button>
        <button
          onClick={() => setManageTeamsOpen(true)}
          className={`rounded-full bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 ${focusRing}`}
        >
          管理赛事球队
        </button>
        <button
          onClick={() => setCreateOpen(true)}
          className={`rounded-full bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 ${focusRing}`}
        >
          新建比赛
        </button>
      </header>

      <div className="mb-5 flex gap-1.5 rounded-xl border border-slate-200 bg-white p-1 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {FILTERS.map((f) => (
          <button
            key={f.k}
            onClick={() => setFilter(f.k)}
            className={`flex-1 rounded-lg px-3 py-2 text-xs font-medium transition-all whitespace-nowrap ${filter === f.k ? "bg-emerald-600 text-white shadow-sm" : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"} ${focusRing}`}
          >
            {f.v}
          </button>
        ))}
      </div>

      {listLoading && (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800"
            />
          ))}
        </div>
      )}
      {listError && (
        <ErrorState
          message={listError}
          onRetry={() => fetchMatches(pagination.page, filter)}
        />
      )}
      {!listLoading && !listError && matches.length === 0 && (
        <p className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
          暂无比赛
        </p>
      )}

      {!listLoading && !listError && matches.length > 0 && (
        <>
          <div className="space-y-2.5">
            {matches.map((m) => (
              <div key={m.id} onClick={() => openEdit(m)} className={cardClass}>
                <div
                  className={`h-1 bg-emerald-600 ${m.status === "in_progress" ? "animate-pulse" : ""}`}
                />
                <div className="px-5 py-4">
                  <div className="mb-2.5 flex items-center gap-2 text-xs">
                    <span className="font-mono text-slate-400 dark:text-slate-500">
                      #{m.id}
                    </span>
                    {m.stage && (
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400">
                        {m.stage} {m.round ?? ""}
                      </span>
                    )}
                    <span className="ml-auto tabular-nums text-slate-400 dark:text-slate-500">
                      {new Date(m.kickoffAt).toLocaleString("zh-CN", {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex-1 text-right">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">
                        {tname(m.homeTeamId)}
                      </span>
                    </div>
                    <span className="min-w-[3rem] text-center text-xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-white">
                      {m.homeScore !== null && m.awayScore !== null
                        ? `${m.homeScore} : ${m.awayScore}`
                        : "— : —"}
                    </span>
                    <div className="flex-1">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">
                        {tname(m.awayTeamId)}
                      </span>
                    </div>
                  </div>
                  <div className="mt-2.5 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setLineupMatch(m);
                      }}
                      aria-label={`编辑比赛 ${m.id} 首发`}
                      className={`rounded-full border border-emerald-600/40 px-3 py-1 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-50 dark:border-emerald-500/40 dark:text-emerald-400 dark:hover:bg-emerald-500/10 ${focusRing}`}
                    >
                      编辑首发
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void removeMatch(m);
                      }}
                      aria-label={`删除比赛 ${m.id}`}
                      className={`rounded-full border border-rose-300 px-3 py-1 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-50 dark:border-rose-800 dark:text-rose-400 dark:hover:bg-rose-950/30 ${focusRing}`}
                    >
                      删除
                    </button>
                    <span className={`ml-auto ${badgeClass(m.status)}`}>
                      {STATUS_LABELS[m.status]}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
          {totalPages > 1 && (
            <div className="mt-6 flex items-center justify-center gap-1.5">
              {Array.from({ length: totalPages }).map((_, i) => (
                <button
                  key={i}
                  onClick={() => fetchMatches(i + 1, filter)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${pagination.page === i + 1 ? "bg-emerald-600 text-white dark:bg-emerald-600" : "text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"} ${focusRing}`}
                >
                  {i + 1}
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {editing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4 transition-opacity"
          onClick={() => setEditing(null)}
        >
          <div
            className="w-full max-w-sm overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {tname(editing.homeTeamId)} vs {tname(editing.awayTeamId)}
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                #{editing.id} · {editing.stage ?? ""} {editing.round ?? ""}
              </p>
            </div>

            <form onSubmit={handleSubmit}>
              <div className="space-y-4 px-5 py-4">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    比赛状态
                  </label>
                  <select
                    value={editStatus}
                    onChange={(e) =>
                      setEditStatus(e.target.value as MatchStatus)
                    }
                    className={`w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-white ${focusRing}`}
                  >
                    {STATUS_OPTIONS.map((s) => (
                      <option key={s} value={s}>
                        {STATUS_LABELS[s]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    比分
                  </label>
                  <div className="flex items-center gap-2.5">
                    <span className="w-0 flex-1 truncate text-right text-xs text-slate-500 dark:text-slate-400">
                      {tname(editing.homeTeamId)}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={99}
                      value={editHome}
                      onChange={(e) => setEditHome(e.target.value)}
                      placeholder="—"
                      className={`w-16 rounded-xl border border-slate-200 bg-slate-50 px-0 py-2 text-center text-lg font-bold tabular-nums text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-white ${focusRing}`}
                    />
                    <span className="text-sm text-slate-400 dark:text-slate-500">
                      :
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={99}
                      value={editAway}
                      onChange={(e) => setEditAway(e.target.value)}
                      placeholder="—"
                      className={`w-16 rounded-xl border border-slate-200 bg-slate-50 px-0 py-2 text-center text-lg font-bold tabular-nums text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-white ${focusRing}`}
                    />
                    <span className="w-0 flex-1 text-xs text-slate-500 dark:text-slate-400">
                      {tname(editing.awayTeamId)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex gap-2.5 border-t border-slate-200 px-5 py-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className={`flex-1 rounded-full border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 ${focusRing}`}
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={editSubmitting}
                  className={`flex-1 rounded-full bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 ${focusRing}`}
                >
                  {editSubmitting ? "保存中..." : "保存结果"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {createOpen && (
        <CreateMatchModal
          onClose={() => setCreateOpen(false)}
          onSaved={() => {
            setCreateOpen(false);
            showToast("比赛已创建", "success");
            fetchMatches(pagination.page, filter);
          }}
        />
      )}

      {createTournamentOpen && (
        <TournamentFormModal
          onClose={() => setCreateTournamentOpen(false)}
          onCreated={(t) => {
            setCreateTournamentOpen(false);
            showToast(`赛事「${t.name}」已创建`, "success");
          }}
        />
      )}

      {manageTeamsOpen && (
        <ManageTeamsModal
          onClose={() => setManageTeamsOpen(false)}
          onSaved={() => {
            setManageTeamsOpen(false);
            showToast("赛事球队已更新", "success");
          }}
        />
      )}

      {lineupMatch && (
        <LineupEditor
          match={lineupMatch}
          onClose={() => setLineupMatch(null)}
          onSaved={() => showToast("首发已保存", "success")}
        />
      )}

      {toast && (
        <div className="fixed left-1/2 top-5 z-[200] -translate-x-1/2 animate-[slideDown_0.25s_ease]">
          <div
            className={`rounded-lg px-5 py-3 text-sm font-semibold shadow-md ${toast.type === "success" ? "bg-emerald-600 text-white" : "bg-red-600 text-white"}`}
          >
            {toast.msg}
          </div>
        </div>
      )}
    </div>
  );
}
