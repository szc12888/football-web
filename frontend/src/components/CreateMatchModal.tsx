"use client";

import { useCallback, useEffect, useState } from "react";
import { apiGet, apiPost } from "@/lib/api.client";
import { ApiError } from "@/lib/api-error";
import type { Team, Tournament } from "@/lib/types";
import { ErrorState } from "@/components/ErrorState";
import { focusRing } from "@/lib/focus-ring";

const inputClass =
  "w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder-slate-500";

export function CreateMatchModal({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: () => void;
}) {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [tournamentId, setTournamentId] = useState("");
  const [homeTeamId, setHomeTeamId] = useState("");
  const [awayTeamId, setAwayTeamId] = useState("");
  const [kickoffAt, setKickoffAt] = useState("");
  const [stage, setStage] = useState("");
  const [round, setRound] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  const [showQuickCreate, setShowQuickCreate] = useState(false);
  const [quickName, setQuickName] = useState("");
  const [quickYear, setQuickYear] = useState("");
  const [quickCountry, setQuickCountry] = useState("");
  const [quickSubmitting, setQuickSubmitting] = useState(false);
  const [quickError, setQuickError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const [tour, team] = await Promise.all([
        apiGet<{ data: Tournament[] }>("/api/tournaments"),
        apiGet<{ data: Team[] }>("/api/teams?pageSize=100"),
      ]);
      setTournaments(tour.data);
      setTeams(team.data);
    } catch {
      setLoadError("加载赛事与球队失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const homeOptions = teams.filter((t) => t.id !== Number(awayTeamId));
  const awayOptions = teams.filter((t) => t.id !== Number(homeTeamId));

  const canSubmit =
    tournamentId !== "" &&
    homeTeamId !== "" &&
    awayTeamId !== "" &&
    homeTeamId !== awayTeamId &&
    kickoffAt !== "" &&
    !submitting;

  const handleQuickCreate = async () => {
    if (quickSubmitting) return;
    const name = quickName.trim();
    if (!name) {
      setQuickError("请输入赛事名称");
      return;
    }
    setQuickSubmitting(true);
    setQuickError("");
    try {
      const body = await apiPost<{ data: Tournament }>(
        "/api/admin/tournaments",
        {
          name,
          ...(quickYear.trim() ? { year: quickYear.trim() } : {}),
          ...(quickCountry.trim() ? { country: quickCountry.trim() } : {}),
        },
      );
      setTournaments((prev) => [...prev, body.data]);
      setTournamentId(String(body.data.id));
      setShowQuickCreate(false);
      setQuickName("");
      setQuickYear("");
      setQuickCountry("");
    } catch (err) {
      if (err instanceof ApiError && err.code === "TOURNAMENT_NAME_TAKEN") {
        setQuickError("赛事名称已存在");
      } else {
        setQuickError(
          err instanceof ApiError || err instanceof Error
            ? err.message
            : "网络错误，请重试",
        );
      }
    } finally {
      setQuickSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    let kickoffIso: string;
    try {
      kickoffIso = new Date(kickoffAt).toISOString();
    } catch {
      setSubmitError("开赛时间格式不正确");
      return;
    }
    setSubmitting(true);
    setSubmitError("");
    try {
      await apiPost("/api/admin/matches", {
        tournamentId: Number(tournamentId),
        homeTeamId: Number(homeTeamId),
        awayTeamId: Number(awayTeamId),
        kickoffAt: kickoffIso,
        ...(stage.trim() ? { stage: stage.trim() } : {}),
        ...(round.trim() ? { round: round.trim() } : {}),
      });
      onSaved();
    } catch (err) {
      if (err instanceof ApiError && err.code === "MATCH_DUPLICATE") {
        setSubmitError("该比赛已存在");
      } else {
        setSubmitError(
          err instanceof ApiError || err instanceof Error
            ? err.message
            : "网络错误，请重试",
        );
      }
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
        className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            新建比赛
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            选择赛事与两支球队，创建未开始的比赛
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
            <div className="h-10 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
          </div>
        ) : loadError ? (
          <div className="px-5 py-6">
            <ErrorState message={loadError} onRetry={() => void load()} />
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="max-h-[60vh] space-y-4 overflow-y-auto px-5 py-4">
              {submitError && (
                <p
                  role="alert"
                  className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[13px] font-medium text-rose-700 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-300"
                >
                  {submitError}
                </p>
              )}

              <div>
                <label
                  htmlFor="create-match-tournament"
                  className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  赛事
                </label>
                <div className="flex items-center gap-2">
                  <select
                    id="create-match-tournament"
                    value={tournamentId}
                    onChange={(e) => {
                      setTournamentId(e.target.value);
                      setSubmitError("");
                    }}
                    className={`${inputClass} flex-1 ${focusRing}`}
                  >
                    <option value="">请选择赛事</option>
                    {tournaments.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setShowQuickCreate((v) => !v)}
                    aria-label="新建赛事"
                    className={`h-10 w-10 flex-none rounded-xl border border-emerald-600/40 text-lg font-bold text-emerald-700 transition-colors hover:bg-emerald-50 dark:border-emerald-500/40 dark:text-emerald-400 dark:hover:bg-emerald-500/10 ${focusRing}`}
                  >
                    +
                  </button>
                </div>

                {showQuickCreate && (
                  <div className="mt-3 space-y-3 rounded-xl border border-emerald-600/30 bg-emerald-50/50 p-3 dark:border-emerald-500/30 dark:bg-emerald-500/5">
                    {quickError && (
                      <p
                        role="alert"
                        className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] font-medium text-rose-700 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-300"
                      >
                        {quickError}
                      </p>
                    )}
                    <div>
                      <label
                        htmlFor="create-tournament-name"
                        className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        赛事名称
                      </label>
                      <input
                        id="create-tournament-name"
                        value={quickName}
                        onChange={(e) => {
                          setQuickName(e.target.value);
                          setQuickError("");
                        }}
                        placeholder="如：2025 世界杯"
                        maxLength={100}
                        className={`${inputClass} ${focusRing}`}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="create-tournament-year"
                          className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          年份
                        </label>
                        <input
                          id="create-tournament-year"
                          value={quickYear}
                          onChange={(e) => setQuickYear(e.target.value)}
                          placeholder="如：2025"
                          maxLength={20}
                          className={`${inputClass} ${focusRing}`}
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="create-tournament-country"
                          className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          举办国
                        </label>
                        <input
                          id="create-tournament-country"
                          value={quickCountry}
                          onChange={(e) => setQuickCountry(e.target.value)}
                          placeholder="如：中国"
                          maxLength={50}
                          className={`${inputClass} ${focusRing}`}
                        />
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleQuickCreate()}
                      disabled={quickSubmitting}
                      className={`w-full rounded-full bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 ${focusRing}`}
                    >
                      {quickSubmitting ? "创建中..." : "创建赛事"}
                    </button>
                  </div>
                )}
              </div>

              <div>
                <label
                  htmlFor="create-match-home"
                  className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  主队
                </label>
                <select
                  id="create-match-home"
                  value={homeTeamId}
                  onChange={(e) => {
                    setHomeTeamId(e.target.value);
                    setSubmitError("");
                  }}
                  className={`${inputClass} ${focusRing}`}
                >
                  <option value="">请选择主队</option>
                  {homeOptions.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="create-match-away"
                  className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  客队
                </label>
                <select
                  id="create-match-away"
                  value={awayTeamId}
                  onChange={(e) => {
                    setAwayTeamId(e.target.value);
                    setSubmitError("");
                  }}
                  className={`${inputClass} ${focusRing}`}
                >
                  <option value="">请选择客队</option>
                  {awayOptions.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="create-match-kickoff"
                  className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  开赛时间
                </label>
                <input
                  id="create-match-kickoff"
                  type="datetime-local"
                  value={kickoffAt}
                  onChange={(e) => {
                    setKickoffAt(e.target.value);
                    setSubmitError("");
                  }}
                  className={`${inputClass} ${focusRing}`}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="create-match-stage"
                    className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    阶段
                  </label>
                  <input
                    id="create-match-stage"
                    value={stage}
                    onChange={(e) => setStage(e.target.value)}
                    placeholder="如：小组赛 A 组"
                    maxLength={50}
                    className={`${inputClass} ${focusRing}`}
                  />
                </div>
                <div>
                  <label
                    htmlFor="create-match-round"
                    className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    轮次
                  </label>
                  <input
                    id="create-match-round"
                    value={round}
                    onChange={(e) => setRound(e.target.value)}
                    placeholder="如：第 1 轮"
                    maxLength={50}
                    className={`${inputClass} ${focusRing}`}
                  />
                </div>
              </div>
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
                disabled={!canSubmit}
                className={`flex-1 rounded-full bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 ${focusRing}`}
              >
                {submitting ? "创建中..." : "创建比赛"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
