"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useUser } from "@/lib/auth-context";
import { apiPatch } from "@/lib/api.client";
import { ApiError } from "@/lib/api-error";
import type {
  Match,
  MatchStatus,
  Pagination,
  Team,
  Tournament,
} from "@/lib/types";
import { ErrorState } from "@/components/ErrorState";
import { LineupEditor } from "@/components/LineupEditor";
import { CreateMatchModal } from "@/components/CreateMatchModal";
import { ManageTeamsModal } from "@/components/ManageTeamsModal";
import { Pagination as PaginationNav } from "@/components/Pagination";
import { focusRing } from "@/lib/focus-ring";
import { formatKickoffAt } from "@/lib/format";
import { getEffectiveStatus } from "@/lib/effective-status";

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

const inputClass =
  "w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder-slate-500";

/** 017b AC-10：赛况管理二级界面——某赛事比赛管理（状态/阶段筛选 + 搜索 + 新建/首发/删除）。 */
export default function AdminTournamentMatchesPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const tournamentId = Number(params.id);
  const { user, loading: userLoading } = useUser();

  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [matches, setMatches] = useState<Match[]>([]);
  const [teams, setTeams] = useState<Map<number, string>>(new Map());
  const [pagination, setPagination] = useState<Pagination>({
    page: 1,
    pageSize: 20,
    total: 0,
  });
  const [filter, setFilter] = useState("");
  const [stageFilter, setStageFilter] = useState("");
  const [stages, setStages] = useState<string[]>([]);
  const [searchInput, setSearchInput] = useState("");
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState("");

  const [editing, setEditing] = useState<Match | null>(null);
  const [lineupMatch, setLineupMatch] = useState<Match | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [manageTeamsOpen, setManageTeamsOpen] = useState(false);
  const [editStatus, setEditStatus] = useState<MatchStatus>("scheduled");
  const [editHome, setEditHome] = useState("");
  const [editAway, setEditAway] = useState("");
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [toast, setToast] = useState<{
    msg: string;
    type: "success" | "error";
  } | null>(null);
  // 首帧标记：挂载时 fetchMatches 已由 [tournamentId] effect 触发，本 effect 首帧跳过避免重复请求
  const firstRenderRef = useRef(true);
  // 竞态防护：赛事/阶段请求与比赛列表请求各自独立计数（latest-wins）。
  // 不可共用一个计数器——fetchMatches 与 fetchTournament 经常连调，
  // 后者会递增计数导致前者的响应被当作过期丢弃（列表不刷新的 bug）
  const tournamentSeqRef = useRef(0);
  const matchSeqRef = useRef(0);

  useEffect(() => {
    if (!userLoading && (!user || user.role !== "admin")) router.push("/");
  }, [user, userLoading, router]);

  const showToast = (msg: string, type: "success" | "error") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 2600);
  };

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

  // 赛事信息 + 该赛事阶段列表（用于阶段筛选）
  const fetchTournament = useCallback(async () => {
    // 竞态防护：latest-wins，赛事切换时丢弃过期响应
    const seq = ++tournamentSeqRef.current;
    try {
      const res = await fetch(`/api/tournaments/${tournamentId}`);
      if (res.ok) {
        const b = (await res.json()) as { data: Tournament };
        if (seq !== tournamentSeqRef.current) return;
        setTournament(b.data);
      }
    } catch {}
    try {
      const res = await fetch(
        `/api/matches?tournamentId=${tournamentId}&pageSize=100`,
      );
      if (res.ok) {
        const b = (await res.json()) as { data: Match[] };
        if (seq !== tournamentSeqRef.current) return;
        const set = new Set<string>();
        b.data.forEach((m) => {
          if (m.stage) set.add(m.stage);
        });
        setStages(Array.from(set).sort());
      }
    } catch {}
  }, [tournamentId]);

  const fetchMatches = useCallback(
    async (page: number, status: string, stage: string, q: string) => {
      // 竞态防护：latest-wins，快速切换筛选/翻页时丢弃过期响应
      const seq = ++matchSeqRef.current;
      setListLoading(true);
      setListError("");
      try {
        const params = new URLSearchParams({
          tournamentId: String(tournamentId),
          page: String(page),
          pageSize: "20",
        });
        if (status) params.set("status", status);
        if (stage) params.set("stage", stage);
        // 搜索：数字 → 比赛 id；文字 → 赛事球队名匹配
        const trimmed = q.trim();
        if (trimmed) {
          if (/^\d+$/.test(trimmed)) {
            params.set("id", trimmed);
          } else {
            // 该赛事球队按名匹配
            const tRes = await fetch(
              `/api/tournaments/${tournamentId}/teams?pageSize=100`,
            );
            if (tRes.ok) {
              const tb = (await tRes.json()) as { data: Team[] };
              const hit = tb.data.find(
                (t) =>
                  t.name.toLowerCase().includes(trimmed.toLowerCase()) ||
                  t.shortName.toLowerCase().includes(trimmed.toLowerCase()),
              );
              if (hit) params.set("teamId", String(hit.id));
              else {
                if (seq !== matchSeqRef.current) return;
                setMatches([]);
                setPagination({ page: 1, pageSize: 20, total: 0 });
                setListLoading(false);
                return;
              }
            }
          }
        }
        const res = await fetch(`/api/matches?${params}`);
        if (!res.ok) throw new Error();
        const body = (await res.json()) as {
          data: Match[];
          pagination: Pagination;
        };
        if (seq !== matchSeqRef.current) return;
        setMatches(body.data);
        setPagination(body.pagination);
        const ids = new Set<number>();
        body.data.forEach((m) => {
          ids.add(m.homeTeamId);
          ids.add(m.awayTeamId);
        });
        setTeams(await fetchTeams(ids));
      } catch {
        if (seq !== matchSeqRef.current) return;
        setListError("加载比赛列表失败");
      } finally {
        if (seq === matchSeqRef.current) setListLoading(false);
      }
    },
    [fetchTeams, tournamentId],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchTournament();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchMatches(1, filter, stageFilter, searchInput);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tournamentId]);

  useEffect(() => {
    if (firstRenderRef.current) {
      firstRenderRef.current = false;
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchMatches(1, filter, stageFilter, searchInput);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, stageFilter, searchInput]);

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
      fetchMatches(pagination.page, filter, stageFilter, searchInput);
      void fetchTournament();
    } catch {
      showToast("网络错误，请重试", "error");
    }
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
      fetchMatches(pagination.page, filter, stageFilter, searchInput);
      void fetchTournament();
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
      <nav className="mb-3 text-[13px] text-slate-500 dark:text-slate-400">
        <Link
          href="/admin/matches"
          className={`hover:text-emerald-600 ${focusRing} rounded`}
        >
          赛事管理
        </Link>
        <span className="mx-1.5">/</span>
        <span className="font-medium text-slate-700 dark:text-slate-300">
          {tournament?.name ?? `#${tournamentId}`}
        </span>
      </nav>

      <header className="mb-6 flex flex-wrap items-center gap-3">
        <div className="h-2 w-2 rounded-full bg-emerald-600" />
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          {tournament?.name ?? "比赛管理"}
        </h1>
        <span className="ml-auto text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          共 {pagination.total} 场比赛
        </span>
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

      <div className="mb-3 grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_160px_1fr]">
        <input
          type="search"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="搜索：比赛 ID 或球队名"
          aria-label="搜索比赛"
          className={`${inputClass} ${focusRing}`}
        />
        <select
          value={stageFilter}
          onChange={(e) => setStageFilter(e.target.value)}
          aria-label="阶段筛选"
          className={`${inputClass} ${focusRing}`}
        >
          <option value="">全部阶段</option>
          {stages.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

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

      {!listLoading && listError && (
        <ErrorState
          message={listError}
          onRetry={() => void fetchMatches(1, filter, stageFilter, searchInput)}
        />
      )}

      {!listLoading && !listError && matches.length === 0 && (
        <div className="rounded-xl border border-dashed border-slate-300 px-4 py-10 text-center text-sm text-slate-400 dark:border-slate-600 dark:text-slate-500">
          该赛事还没有匹配的比赛
        </div>
      )}

      {!listLoading && !listError && matches.length > 0 && (
        <div className="space-y-3">
          {matches.map((m) => (
            <div key={m.id} className={cardClass} onClick={() => openEdit(m)}>
              <div className="px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold text-slate-400 tabular-nums">
                    #{m.id}
                  </span>
                  {m.stage && (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                      {m.stage}
                    </span>
                  )}
                  <span className="ml-auto text-[11px] text-slate-400 tabular-nums">
                    {formatKickoffAt(m.kickoffAt)}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center gap-3">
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
                  <span
                    className={`ml-auto ${badgeClass(getEffectiveStatus(m))}`}
                  >
                    {STATUS_LABELS[getEffectiveStatus(m)]}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div className="mt-6">
          <PaginationNav
            page={pagination.page}
            pageSize={pagination.pageSize}
            total={pagination.total}
            onPageChange={(n) =>
              void fetchMatches(n, filter, stageFilter, searchInput)
            }
          />
        </div>
      )}

      {editing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
          onClick={() => setEditing(null)}
        >
          <div
            className="w-full max-w-sm overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                录入比赛结果
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                #{editing.id} · {tname(editing.homeTeamId)} vs{" "}
                {tname(editing.awayTeamId)}
              </p>
            </div>
            <form onSubmit={handleSubmit}>
              <div className="space-y-4 px-5 py-4">
                <div>
                  <label
                    htmlFor="edit-status"
                    className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    状态
                  </label>
                  <select
                    id="edit-status"
                    value={editStatus}
                    onChange={(e) =>
                      setEditStatus(e.target.value as MatchStatus)
                    }
                    className={`${inputClass} ${focusRing}`}
                  >
                    {STATUS_OPTIONS.map((s) => (
                      <option key={s} value={s}>
                        {STATUS_LABELS[s]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="edit-home"
                      className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      主队比分
                    </label>
                    <input
                      id="edit-home"
                      value={editHome}
                      onChange={(e) => setEditHome(e.target.value)}
                      inputMode="numeric"
                      className={`${inputClass} ${focusRing}`}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="edit-away"
                      className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      客队比分
                    </label>
                    <input
                      id="edit-away"
                      value={editAway}
                      onChange={(e) => setEditAway(e.target.value)}
                      inputMode="numeric"
                      className={`${inputClass} ${focusRing}`}
                    />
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
          initialTournamentId={tournamentId}
          onClose={() => setCreateOpen(false)}
          onSaved={() => {
            setCreateOpen(false);
            showToast("比赛已创建", "success");
            fetchMatches(pagination.page, filter, stageFilter, searchInput);
            void fetchTournament();
          }}
        />
      )}

      {manageTeamsOpen && tournament && (
        <ManageTeamsModal
          tournament={tournament}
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
