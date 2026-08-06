"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiDelete, apiPost } from "@/lib/api.client";
import { ApiError } from "@/lib/api-error";
import type {
  AdminPlayerArchive,
  AdminPlayerSummaryEntry,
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

const smallBtn = `rounded-full border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 ${focusRing}`;

/** 019b：档案参赛关联管理弹窗——列表（含 linkId 移除）+ 添加关联（赛事 → 该赛事球队）。 */
export function PlayerLinksModal({
  player,
  onClose,
  onChanged,
}: {
  player: AdminPlayerArchive;
  onClose: () => void;
  onChanged: (verb: "added" | "removed") => void;
}) {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [tournamentId, setTournamentId] = useState<number | null>(null);
  const [teams, setTeams] = useState<Team[]>([]);
  const [teamLoading, setTeamLoading] = useState(false);
  const [teamId, setTeamId] = useState<number | null>(null);
  const [number, setNumber] = useState("");
  const [position, setPosition] = useState<PlayerPosition>("MF");
  const [isStarter, setIsStarter] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [removingId, setRemovingId] = useState<number | null>(null);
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
    if (tournamentId === null) return;
    setTeamLoading(true);
    setTeamId(null);
    setError("");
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
  }, [tournamentId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadTeams();
  }, [loadTeams]);

  const handleRemove = async (link: AdminPlayerSummaryEntry) => {
    if (
      !window.confirm(
        `确定移除「${player.name}」在 ${link.tournamentName} ${link.teamName} 的参赛关联？\n移除后档案本身仍保留（可在其他赛事继续关联）。`,
      )
    )
      return;
    setRemovingId(link.linkId);
    setError("");
    try {
      await apiDelete(`/api/admin/player-links/${link.linkId}`);
      onChanged("removed");
    } catch (err) {
      setError(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : "网络错误，请重试",
      );
    } finally {
      setRemovingId(null);
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || tournamentId === null) return;
    if (teamId === null) {
      setError(
        teams.length === 0 ? "该赛事暂无球队，请先管理赛事球队" : "请选择队伍",
      );
      return;
    }
    const num = Number(number);
    if (number === "" || !Number.isInteger(num) || num < 1 || num > 99) {
      setError("号码需为 1-99 整数");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      await apiPost("/api/admin/players", {
        playerId: player.id,
        tournamentId,
        teamId,
        name: player.name,
        position,
        number: num,
        isStarter,
      });
      setTournamentId(null);
      setTeamId(null);
      setNumber("");
      setPosition("MF");
      setIsStarter(false);
      onChanged("added");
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
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            参赛关联
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {player.name} · {player.summary.length} 项参赛记录
          </p>
        </div>

        <div className="max-h-[55vh] space-y-4 overflow-y-auto px-5 py-4">
          {error && (
            <p
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[13px] font-medium text-rose-700 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-300"
            >
              {error}
            </p>
          )}

          {player.summary.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 px-3 py-6 text-center text-[13px] text-slate-400 dark:border-slate-600 dark:text-slate-500">
              暂无参赛关联
            </p>
          ) : (
            <ul className="space-y-1.5">
              {player.summary.map((s) => (
                <li
                  key={s.linkId}
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800/60"
                >
                  <Link
                    href={`/tournaments/${s.tournamentId}`}
                    className={`text-[13px] font-semibold text-emerald-700 hover:underline dark:text-emerald-400 ${focusRing} rounded`}
                  >
                    {s.tournamentName}
                  </Link>
                  <span className="text-slate-400 dark:text-slate-500">·</span>
                  <Link
                    href={`/teams/${s.teamId}`}
                    className={`text-[13px] font-semibold text-slate-900 hover:underline dark:text-white ${focusRing} rounded`}
                  >
                    {s.teamName}
                  </Link>
                  <span className="flex h-5 w-5 flex-none items-center justify-center rounded border border-slate-200 bg-white font-mono text-[10px] font-bold text-slate-500 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-400">
                    #{s.number}
                  </span>
                  <span className="flex-none rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                    {s.position}
                  </span>
                  {s.isStarter && (
                    <span className="flex-none rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400">
                      首发
                    </span>
                  )}
                  <button
                    onClick={() => void handleRemove(s)}
                    disabled={removingId === s.linkId}
                    aria-label={`移除 ${s.teamName} 关联`}
                    className={`${smallBtn} ml-auto border-rose-200 text-rose-600 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-400 dark:hover:bg-rose-950/30 disabled:opacity-50`}
                  >
                    {removingId === s.linkId ? "移除中..." : "移除"}
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 dark:border-emerald-500/30 dark:bg-emerald-500/5">
            <p className="mb-3 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
              添加参赛关联
            </p>
            <form onSubmit={handleAdd} className="space-y-3">
              <div>
                <label
                  htmlFor="link-tournament"
                  className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  赛事
                </label>
                <select
                  id="link-tournament"
                  value={tournamentId ?? ""}
                  onChange={(e) =>
                    setTournamentId(
                      e.target.value === "" ? null : Number(e.target.value),
                    )
                  }
                  className={`${inputClass} ${focusRing}`}
                >
                  <option value="" disabled>
                    {tournaments.length === 0 ? "加载赛事中..." : "请选择赛事"}
                  </option>
                  {tournaments.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} · {t.year}
                    </option>
                  ))}
                </select>
              </div>
              {tournamentId !== null && (
                <div>
                  <label
                    htmlFor="link-team"
                    className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    队伍
                  </label>
                  <select
                    id="link-team"
                    value={teamId ?? ""}
                    onChange={(e) =>
                      setTeamId(
                        e.target.value === "" ? null : Number(e.target.value),
                      )
                    }
                    disabled={teamLoading || teams.length === 0}
                    className={`${inputClass} ${focusRing} disabled:opacity-60`}
                  >
                    {teamLoading ? (
                      <option value="">加载球队中...</option>
                    ) : teams.length === 0 ? (
                      <option value="">该赛事暂无球队，请先管理赛事球队</option>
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
              )}
              {tournamentId !== null && teams.length > 0 && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="link-number"
                      className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      号码
                    </label>
                    <input
                      id="link-number"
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
                      htmlFor="link-position"
                      className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      位置
                    </label>
                    <select
                      id="link-position"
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
                </div>
              )}
              {tournamentId !== null && teams.length > 0 && (
                <label className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={isStarter}
                    onChange={(e) => setIsStarter(e.target.checked)}
                    className={`h-4 w-4 accent-emerald-600 ${focusRing} rounded`}
                  />
                  首发球员
                </label>
              )}
              <button
                type="submit"
                disabled={submitting || tournamentId === null}
                className={`w-full rounded-full bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 ${focusRing}`}
              >
                {submitting ? "添加中..." : "添加关联"}
              </button>
            </form>
          </div>
        </div>

        <div className="flex border-t border-slate-200 px-5 py-4 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className={`flex-1 rounded-full border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 ${focusRing}`}
          >
            关闭
          </button>
        </div>
      </div>
    </div>
  );
}
