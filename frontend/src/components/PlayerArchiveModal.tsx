"use client";

import { useCallback, useEffect, useState } from "react";
import { apiPatch, apiPost } from "@/lib/api.client";
import { ApiError } from "@/lib/api-error";
import type {
  AdminPlayerArchive,
  PlayerPosition,
  Team,
  Tournament,
} from "@/lib/types";
import { focusRing } from "@/lib/focus-ring";

const POSITION_OPTIONS: Array<{ value: PlayerPosition; label: string }> = [
  { value: "GK", label: "门将（GK）" },
  { value: "DF", label: "后卫（DF）" },
  { value: "MF", label: "中场（MF）" },
  { value: "FW", label: "前锋（FW）" },
];

const inputClass =
  "w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder-slate-500";

/** 019b：新增/编辑球员档案弹窗。创建模式支持可选首次参赛关联（选赛事才需关联字段）。 */
export function PlayerArchiveModal({
  initial,
  onClose,
  onSaved,
}: {
  initial: AdminPlayerArchive | null;
  onClose: () => void;
  onSaved: (player: AdminPlayerArchive) => void;
}) {
  const isEdit = initial !== null;
  const [name, setName] = useState(initial?.name ?? "");
  const [photoUrl, setPhotoUrl] = useState(initial?.photoUrl ?? "");
  const [tournamentId, setTournamentId] = useState<number | null>(null);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [teamLoading, setTeamLoading] = useState(false);
  const [teamId, setTeamId] = useState<number | null>(null);
  const [number, setNumber] = useState("");
  const [position, setPosition] = useState<PlayerPosition>("MF");
  const [isStarter, setIsStarter] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/tournaments?pageSize=100")
      .then((res) => (res.ok ? res.json() : { data: [] }))
      .then((body: { data: Tournament[] }) => {
        if (!cancelled) setTournaments(body.data);
      })
      .catch(() => {
        if (!cancelled) setTournaments([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const loadTeams = useCallback(async () => {
    if (isEdit || tournamentId === null) return;
    setTeamLoading(true);
    setTeamId(null);
    try {
      const res = await fetch(`/api/admin/tournaments/${tournamentId}/teams`);
      if (!res.ok) {
        setTeams([]);
        return;
      }
      const body = (await res.json()) as { data: Team[] };
      setTeams(body.data);
    } catch {
      setTeams([]);
    } finally {
      setTeamLoading(false);
    }
  }, [tournamentId, isEdit]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadTeams();
  }, [loadTeams]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("请输入球员姓名");
      return;
    }
    const hasLink = tournamentId !== null;
    if (hasLink && teamId === null) {
      setError(
        teams.length === 0
          ? "该赛事暂无球队，请先管理赛事球队"
          : "请选择关联队伍",
      );
      return;
    }
    let num = 0;
    if (hasLink) {
      num = Number(number);
      if (number === "" || !Number.isInteger(num) || num < 1 || num > 99) {
        setError("号码需为 1-99 整数");
        return;
      }
    }
    setSubmitting(true);
    setError("");
    try {
      let body: { data: AdminPlayerArchive };
      const photo = photoUrl.trim();
      if (isEdit && initial) {
        body = await apiPatch<{ data: AdminPlayerArchive }>(
          `/api/admin/players/${initial.id}`,
          {
            name: trimmed,
            ...(photo ? { photoUrl: photo } : {}),
          },
        );
      } else if (hasLink && teamId !== null) {
        body = await apiPost<{ data: AdminPlayerArchive }>(
          "/api/admin/players",
          {
            name: trimmed,
            ...(photo ? { photoUrl: photo } : {}),
            tournamentId,
            teamId,
            number: num,
            position,
            isStarter,
          },
        );
      } else {
        body = await apiPost<{ data: AdminPlayerArchive }>(
          "/api/admin/players",
          {
            name: trimmed,
            ...(photo ? { photoUrl: photo } : {}),
          },
        );
      }
      onSaved(body.data);
    } catch (err) {
      setError(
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
        className="w-full max-w-sm overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            {isEdit ? "编辑档案" : "新增档案"}
          </h2>
          {!isEdit && (
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              可同时填写首次参赛关联（赛事/队伍/号码/位置/首发）
            </p>
          )}
        </div>

        <form onSubmit={handleSubmit}>
          <div className="space-y-4 px-5 py-4">
            {error && (
              <p
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[13px] font-medium text-rose-700 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-300"
              >
                {error}
              </p>
            )}
            <div>
              <label
                htmlFor="archive-name"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                姓名
              </label>
              <input
                id="archive-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="球员姓名"
                className={`${inputClass} ${focusRing}`}
              />
            </div>
            <div>
              <label
                htmlFor="archive-photo-url"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                照片链接
              </label>
              <input
                id="archive-photo-url"
                value={photoUrl}
                onChange={(e) => setPhotoUrl(e.target.value)}
                placeholder="https://...（可选）"
                className={`${inputClass} ${focusRing}`}
              />
            </div>
            {!isEdit && (
              <>
                <div>
                  <label
                    htmlFor="archive-tournament"
                    className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    关联赛事
                  </label>
                  <select
                    id="archive-tournament"
                    value={tournamentId ?? ""}
                    onChange={(e) =>
                      setTournamentId(
                        e.target.value === "" ? null : Number(e.target.value),
                      )
                    }
                    className={`${inputClass} ${focusRing}`}
                  >
                    <option value="">不关联（仅创建档案）</option>
                    {tournaments.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} · {t.year}
                      </option>
                    ))}
                  </select>
                </div>
                {tournamentId !== null && (
                  <>
                    <div>
                      <label
                        htmlFor="archive-team"
                        className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        关联队伍
                      </label>
                      <select
                        id="archive-team"
                        value={teamId ?? ""}
                        onChange={(e) =>
                          setTeamId(
                            e.target.value === ""
                              ? null
                              : Number(e.target.value),
                          )
                        }
                        disabled={teamLoading || teams.length === 0}
                        className={`${inputClass} ${focusRing} disabled:opacity-60`}
                      >
                        {teamLoading ? (
                          <option value="">加载球队中...</option>
                        ) : teams.length === 0 ? (
                          <option value="">
                            该赛事暂无球队，请先管理赛事球队
                          </option>
                        ) : (
                          <>
                            <option value="">请选择队伍</option>
                            {teams.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.name}
                              </option>
                            ))}
                          </>
                        )}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="archive-number"
                        className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        关联号码
                      </label>
                      <input
                        id="archive-number"
                        type="number"
                        min={1}
                        max={99}
                        value={number}
                        onChange={(e) => setNumber(e.target.value)}
                        placeholder="1-99"
                        className={`${inputClass} ${focusRing}`}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="archive-position"
                        className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        位置
                      </label>
                      <select
                        id="archive-position"
                        value={position}
                        onChange={(e) =>
                          setPosition(e.target.value as PlayerPosition)
                        }
                        className={`${inputClass} ${focusRing}`}
                      >
                        {POSITION_OPTIONS.map((p) => (
                          <option key={p.value} value={p.value}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <label className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={isStarter}
                        onChange={(e) => setIsStarter(e.target.checked)}
                        className={`h-4 w-4 accent-emerald-600 ${focusRing} rounded`}
                      />
                      首发球员
                    </label>
                  </>
                )}
              </>
            )}
          </div>

          <div className="flex gap-2.5 border-t border-slate-200 px-5 py-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className={`flex-1 rounded-full border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 ${focusRing}`}
            >
              取消
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={`flex-1 rounded-full bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 ${focusRing}`}
            >
              {submitting ? "保存中..." : isEdit ? "保存修改" : "创建档案"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
