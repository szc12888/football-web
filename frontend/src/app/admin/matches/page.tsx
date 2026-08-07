"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useUser } from "@/lib/auth-context";
import type { Tournament } from "@/lib/types";
import { ErrorState } from "@/components/ErrorState";
import { TournamentFormModal } from "@/components/TournamentFormModal";
import { ManageTeamsModal } from "@/components/ManageTeamsModal";
import { focusRing } from "@/lib/focus-ring";

const inputClass =
  "w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder-slate-500";

/** 017b AC-09：赛况管理一级界面——赛事列表（搜索/新建/删除/进入赛事管理）。 */
export default function AdminTournamentsPage() {
  const router = useRouter();
  const { user, loading: userLoading } = useUser();

  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [searchInput, setSearchInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<Tournament | null>(null);
  const [manageTeams, setManageTeams] = useState<Tournament | null>(null);
  const [toast, setToast] = useState<{
    msg: string;
    type: "success" | "error";
  } | null>(null);
  // 首帧标记：挂载时 fetchTournaments 已由上方 effect 触发，防抖 effect 首帧跳过避免重复请求
  const firstRenderRef = useRef(true);
  // 竞态防护：递增序号标记最新请求（latest-wins）
  const reqSeqRef = useRef(0);

  useEffect(() => {
    if (!userLoading && (!user || user.role !== "admin")) router.push("/");
  }, [user, userLoading, router]);

  const showToast = (msg: string, type: "success" | "error") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 2600);
  };

  const fetchTournaments = useCallback(async (q: string) => {
    // 竞态防护：latest-wins，快速输入搜索时丢弃过期响应
    const seq = ++reqSeqRef.current;
    setLoading(true);
    setLoadError("");
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      const res = await fetch(`/api/tournaments?${params}`);
      if (!res.ok) throw new Error();
      const body = (await res.json()) as { data: Tournament[] };
      if (seq !== reqSeqRef.current) return;
      setTournaments(body.data);
    } catch {
      if (seq !== reqSeqRef.current) return;
      setLoadError("加载赛事失败");
    } finally {
      if (seq === reqSeqRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchTournaments("");
  }, [fetchTournaments]);

  // 防抖搜索
  useEffect(() => {
    if (firstRenderRef.current) {
      firstRenderRef.current = false;
      return;
    }
    const timer = setTimeout(() => {
      void fetchTournaments(searchInput);
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  const removeTournament = async (t: Tournament) => {
    if (
      !window.confirm(
        `删除赛事「${t.name}」？\n将同时删除该赛事的全部比赛（含首发/预测/评论），不影响球队和球员档案。此操作不可恢复。`,
      )
    )
      return;
    try {
      const res = await fetch(`/api/admin/tournaments/${t.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: { message?: string } | null;
        } | null;
        showToast(body?.error?.message || "删除失败，请重试", "error");
        return;
      }
      showToast("赛事已删除", "success");
      fetchTournaments(searchInput);
    } catch {
      showToast("网络错误，请重试", "error");
    }
  };

  if (userLoading)
    return (
      <div className="flex min-h-[calc(100vh-57px)] items-center justify-center">
        <div className="h-8 w-32 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
      </div>
    );
  if (!user || user.role !== "admin") return null;

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:py-14">
      <header className="mb-6 flex flex-wrap items-center gap-3">
        <div className="h-2 w-2 rounded-full bg-emerald-600" />
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          赛事管理
        </h1>
        <span className="ml-auto text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          共 {tournaments.length} 个赛事
        </span>
        <button
          onClick={() => setCreateOpen(true)}
          className={`rounded-full bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 ${focusRing}`}
        >
          新建赛事
        </button>
      </header>

      <div className="mb-5">
        <input
          type="search"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="搜索赛事名称..."
          aria-label="搜索赛事"
          className={`${inputClass} ${focusRing}`}
        />
      </div>

      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-20 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800"
            />
          ))}
        </div>
      ) : loadError ? (
        <ErrorState
          message={loadError}
          onRetry={() => void fetchTournaments(searchInput)}
        />
      ) : tournaments.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 px-4 py-10 text-center text-sm text-slate-400 dark:border-slate-600 dark:text-slate-500">
          {searchInput.trim() ? "没有匹配的赛事" : "还没有赛事，点击右上角新建"}
        </div>
      ) : (
        <ul className="space-y-2.5">
          {tournaments.map((t) => (
            <li
              key={t.id}
              className="group flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm transition-all hover:-translate-y-px hover:border-emerald-600 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
            >
              <Link
                href={`/admin/matches/${t.id}`}
                className={`flex min-w-0 flex-1 items-center gap-3 ${focusRing} rounded`}
              >
                <span
                  className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-gradient-to-br from-emerald-500 to-emerald-700 text-sm font-bold text-white"
                  aria-hidden="true"
                >
                  {t.name.charAt(0)}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-semibold text-slate-900 dark:text-white">
                    {t.name}
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
                    {t.year || "—"} · {t.country || "—"} · 点击进入比赛管理
                  </span>
                </span>
              </Link>
              <button
                type="button"
                onClick={() => setEditing(t)}
                className={`flex-none rounded-full border border-emerald-600/50 px-3 py-1 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-50 dark:border-emerald-500/40 dark:text-emerald-400 dark:hover:bg-emerald-500/10 ${focusRing}`}
              >
                修改赛事信息
              </button>
              <button
                type="button"
                onClick={() => setManageTeams(t)}
                className={`flex-none rounded-full border border-emerald-600/40 px-3 py-1 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-50 dark:border-emerald-500/40 dark:text-emerald-400 dark:hover:bg-emerald-500/10 ${focusRing}`}
              >
                管理球队
              </button>
              <button
                type="button"
                onClick={() => void removeTournament(t)}
                className={`flex-none rounded-full border border-rose-300 px-3 py-1 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-50 dark:border-rose-800 dark:text-rose-400 dark:hover:bg-rose-950/30 ${focusRing}`}
              >
                删除
              </button>
            </li>
          ))}
        </ul>
      )}

      {createOpen && (
        <TournamentFormModal
          onClose={() => setCreateOpen(false)}
          onCreated={(t) => {
            setCreateOpen(false);
            showToast(`赛事「${t.name}」已创建`, "success");
            fetchTournaments(searchInput);
          }}
        />
      )}

      {editing && (
        <TournamentFormModal
          initial={editing}
          onClose={() => setEditing(null)}
          onCreated={(t) => {
            setEditing(null);
            showToast(`赛事信息已更新`, "success");
            fetchTournaments(searchInput);
          }}
        />
      )}

      {manageTeams && (
        <ManageTeamsModal
          tournament={manageTeams}
          onClose={() => setManageTeams(null)}
          onSaved={() => {
            setManageTeams(null);
            showToast("赛事球队已更新", "success");
          }}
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
