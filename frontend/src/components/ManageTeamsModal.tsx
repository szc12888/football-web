"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError } from "@/lib/api-error";
import type { Team, Tournament } from "@/lib/types";
import { ErrorState } from "@/components/ErrorState";
import { focusRing } from "@/lib/focus-ring";

const inputClass =
  "w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder-slate-500";

/** 017b BR-05：赛事侧"管理球队"弹窗——从全局球队勾选加入/移除（全量替换）。
 *  tournament 可空：为空时先选择赛事再管理。 */
export function ManageTeamsModal({
  tournament,
  onClose,
  onSaved,
}: {
  tournament?: Tournament;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [active, setActive] = useState<Tournament | null>(tournament ?? null);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [allTeams, setAllTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      if (!active) {
        const tour = await fetch("/api/tournaments");
        if (!tour.ok) {
          setLoadError("加载赛事失败");
          return;
        }
        const tb = (await tour.json()) as { data: Tournament[] };
        setTournaments(tb.data);
        setSelected(new Set());
        setAllTeams([]);
        return;
      }
      const [cur, all] = await Promise.all([
        fetch(`/api/admin/tournaments/${active.id}/teams`),
        fetch("/api/teams?pageSize=100"),
      ]);
      if (!cur.ok || !all.ok) {
        setLoadError("加载球队失败");
        return;
      }
      const curBody = (await cur.json()) as { data: Team[] };
      const allBody = (await all.json()) as { data: Team[] };
      setAllTeams(allBody.data);
      setSelected(new Set(curBody.data.map((t) => t.id)));
    } catch {
      setLoadError("加载数据失败");
    } finally {
      setLoading(false);
    }
  }, [active]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const toggle = (id: number) => {
    setSubmitError("");
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleDeleteTournament = async () => {
    if (!active) return;
    if (
      !window.confirm(
        `删除赛事「${active.name}」？\n将同时删除该赛事的全部比赛（含首发/预测/评论），不影响球队和球员档案。此操作不可恢复。`,
      )
    )
      return;
    setSubmitting(true);
    setSubmitError("");
    try {
      const res = await fetch(`/api/admin/tournaments/${active.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: { message?: string } | null;
        } | null;
        setSubmitError(body?.error?.message || "删除失败，请重试");
        return;
      }
      onSaved();
    } catch {
      setSubmitError("网络错误，请重试");
    } finally {
      setSubmitting(false);
    }
  };

  const filtered = allTeams.filter((t) =>
    t.name.toLowerCase().includes(search.trim().toLowerCase()),
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !active) return;
    setSubmitting(true);
    setSubmitError("");
    try {
      const res = await fetch(`/api/admin/tournaments/${active.id}/teams`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ teamIds: Array.from(selected) }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: { code?: string; message?: string } | null;
        } | null;
        const code = body?.error?.code;
        const message = body?.error?.message;
        if (code === "TEAM_IN_USE") {
          setSubmitError(message || "移除的球队已被比赛引用，无法从赛事移除");
        } else {
          setSubmitError(message || "保存失败，请重试");
        }
        return;
      }
      onSaved();
    } catch (err) {
      setSubmitError(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : "网络错误，请重试",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4 transition-opacity"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            管理赛事球队
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {active
              ? `${active.name} · 已选 ${selected.size} 队`
              : "请先选择赛事"}
          </p>
        </div>

        {loading ? (
          <div
            role="status"
            aria-label="加载中"
            className="space-y-3 px-5 py-6"
          >
            <div className="h-10 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
            <div className="h-10 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
          </div>
        ) : loadError ? (
          <div className="px-5 py-6">
            <ErrorState message={loadError} onRetry={() => void load()} />
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="max-h-[55vh] space-y-3 overflow-y-auto px-5 py-4">
              {!active && (
                <div>
                  <label
                    htmlFor="manage-teams-tournament"
                    className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    赛事
                  </label>
                  <select
                    id="manage-teams-tournament"
                    value=""
                    onChange={(e) => {
                      const t = tournaments.find(
                        (x) => String(x.id) === e.target.value,
                      );
                      if (t) {
                        setActive(t);
                        setLoadError("");
                      }
                    }}
                    className={`${inputClass} ${focusRing}`}
                  >
                    <option value="">请选择赛事</option>
                    {tournaments.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {submitError && (
                <p
                  role="alert"
                  className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] font-medium text-rose-700 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-300"
                >
                  {submitError}
                </p>
              )}
              {selected.size < 0 ? null : (
                <p className="text-[12px] text-slate-500 dark:text-slate-400">
                  保存将替换该赛事全部参赛球队；移除的球队若已被比赛引用会保存失败。
                </p>
              )}
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="搜索球队..."
                aria-label="搜索球队"
                className={`${inputClass} ${focusRing}`}
              />
              {filtered.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-300 px-3 py-6 text-center text-[13px] text-slate-400 dark:border-slate-600 dark:text-slate-500">
                  没有匹配的球队
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {filtered.map((t) => {
                    const checked = selected.has(t.id);
                    return (
                      <li key={t.id}>
                        <label
                          className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 transition-colors ${
                            checked
                              ? "border-emerald-600/40 bg-emerald-50/60 dark:border-emerald-500/40 dark:bg-emerald-500/10"
                              : "border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggle(t.id)}
                            aria-label={`选择 ${t.name}`}
                            className={`h-4 w-4 flex-none accent-emerald-600 ${focusRing} rounded`}
                          />
                          <span className="truncate text-[13px] font-medium text-slate-900 dark:text-white">
                            {t.name}
                          </span>
                          <span className="ml-auto flex-none text-[11px] text-slate-400 dark:text-slate-500">
                            {t.shortName}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
            <div className="flex gap-2.5 border-t border-slate-200 px-5 py-4 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  if (active) void handleDeleteTournament();
                }}
                disabled={submitting || !active}
                className={`rounded-full border border-rose-300 px-4 py-2.5 text-sm font-semibold text-rose-600 transition-colors hover:bg-rose-50 disabled:opacity-50 dark:border-rose-800 dark:text-rose-400 dark:hover:bg-rose-950/30 ${focusRing}`}
              >
                删除赛事
              </button>
              <button
                type="button"
                onClick={onClose}
                className={`flex-1 rounded-full border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 ${focusRing}`}
              >
                取消
              </button>
              <button
                type="submit"
                disabled={submitting || !active}
                className={`flex-1 rounded-full bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 ${focusRing}`}
              >
                {submitting ? "保存中..." : "保存球队"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
