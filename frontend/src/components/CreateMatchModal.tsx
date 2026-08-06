"use client";

import { useCallback, useEffect, useState } from "react";
import { apiGet, apiPost } from "@/lib/api.client";
import { ApiError } from "@/lib/api-error";
import type { Team, Tournament } from "@/lib/types";
import { ErrorState } from "@/components/ErrorState";
import { focusRing } from "@/lib/focus-ring";

const inputClass =
  "w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder-slate-500";

const KNOCKOUT_STAGES = [
  "Round of 32",
  "Round of 16",
  "Quarterfinals",
  "Semifinals",
  "Final",
  "Third Place",
];

type QualifiedData = {
  teams: Team[];
  pendingCount: number;
  pendingMessage: string;
};

export function CreateMatchModal({
  onClose,
  onSaved,
  initialTournamentId,
}: {
  onClose: () => void;
  onSaved: () => void;
  /** 017b AC-10：二级界面（某赛事内新建比赛）固定赛事。 */
  initialTournamentId?: number;
}) {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [tournamentId, setTournamentId] = useState("");
  const [homeTeamId, setHomeTeamId] = useState("");
  const [awayTeamId, setAwayTeamId] = useState("");
  const [kickoffAt, setKickoffAt] = useState("");
  // 017b：阶段下拉——"custom"=小组赛自由文本（显示输入框）；否则为淘汰赛枚举
  const [stageMode, setStageMode] = useState("custom");
  const [customStage, setCustomStage] = useState("");
  const [round, setRound] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  // 017b：候选过滤——该赛事全部球队 + 当前阶段晋级候选 + 过滤模式
  const [tournamentTeams, setTournamentTeams] = useState<Team[]>([]);
  const [qualified, setQualified] = useState<QualifiedData | null>(null);
  const [filterMode, setFilterMode] = useState<"qualified" | "all">(
    "qualified",
  );
  const [nonQualifiedHint, setNonQualifiedHint] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const tour = await apiGet<{ data: Tournament[] }>("/api/tournaments");
      setTournaments(tour.data);
    } catch {
      setLoadError("加载赛事失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  // 017b AC-10：二级界面固定赛事（加载后自动选中且不可改）
  useEffect(() => {
    if (initialTournamentId && tournaments.length > 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setTournamentId(String(initialTournamentId));
    }
  }, [initialTournamentId, tournaments]);

  const effectiveStage =
    stageMode === "custom" ? customStage.trim() : stageMode;

  // 赛事变化 → 拉该赛事全部球队（候选过滤的"全部"来源）
  useEffect(() => {
    if (!tournamentId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setTournamentTeams([]);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setQualified(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(
          `/api/tournaments/${tournamentId}/teams?pageSize=100`,
        );
        if (!res.ok) return;
        const body = (await res.json()) as {
          data: { list?: Team[]; data?: Team[] };
        };
        const list = Array.isArray(body.data)
          ? (body.data as unknown as Team[])
          : (body.data as { list: Team[] }).list;
        if (!cancelled) setTournamentTeams(Array.isArray(list) ? list : []);
      } catch {
        // 静默：候选过滤失败不阻塞表单
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tournamentId]);

  // 阶段变化（淘汰赛枚举）→ 拉晋级候选；小组赛/自定义不拉（全用赛事球队）
  useEffect(() => {
    if (!tournamentId || stageMode === "custom") {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setQualified(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(
          `/api/tournaments/${tournamentId}/qualified-teams?stage=${encodeURIComponent(stageMode)}`,
        );
        if (!res.ok) return;
        const body = (await res.json()) as { data: QualifiedData };
        if (!cancelled) setQualified(body.data);
      } catch {
        // 静默
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tournamentId, stageMode]);

  // 候选变化 → 若当前选中队不在候选，清理选择 + 弱提示
  useEffect(() => {
    if (filterMode !== "qualified" || !qualified) return;
    const ids = new Set(qualified.teams.map((t) => t.id));
    if (homeTeamId && !ids.has(Number(homeTeamId))) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setHomeTeamId("");
      setNonQualifiedHint("主队不在晋级候选中，已重置选择");
    }
    if (awayTeamId && !ids.has(Number(awayTeamId))) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setAwayTeamId("");
      setNonQualifiedHint("客队不在晋级候选中，已重置选择");
    }
    if (!homeTeamId && !awayTeamId) setNonQualifiedHint("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qualified, filterMode]);

  const baseOptions =
    filterMode === "all"
      ? tournamentTeams
      : (qualified?.teams ?? tournamentTeams);

  const homeOptions = baseOptions.filter((t) => t.id !== Number(awayTeamId));
  const awayOptions = baseOptions.filter((t) => t.id !== Number(homeTeamId));

  const stageLocked =
    stageMode !== "custom" &&
    qualified?.pendingCount === undefined &&
    tournamentId !== "";

  const canSubmit =
    tournamentId !== "" &&
    homeTeamId !== "" &&
    awayTeamId !== "" &&
    homeTeamId !== awayTeamId &&
    kickoffAt !== "" &&
    effectiveStage.length <= 100 &&
    !submitting;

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
        ...(effectiveStage ? { stage: effectiveStage } : {}),
        ...(round.trim() ? { round: round.trim() } : {}),
      });
      onSaved();
    } catch (err) {
      if (err instanceof ApiError && err.code === "MATCH_DUPLICATE") {
        setSubmitError("该比赛已存在");
      } else if (err instanceof ApiError && err.code === "MATCH_STAGE_LOCKED") {
        setSubmitError("该阶段比赛已开始，无法新增");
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
              {nonQualifiedHint && (
                <p
                  role="status"
                  className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[12px] font-medium text-amber-800 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-300"
                >
                  {nonQualifiedHint}
                </p>
              )}

              <div>
                <label
                  htmlFor="create-match-tournament"
                  className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  赛事
                </label>
                <select
                  id="create-match-tournament"
                  value={tournamentId}
                  onChange={(e) => {
                    setTournamentId(e.target.value);
                    setHomeTeamId("");
                    setAwayTeamId("");
                    setSubmitError("");
                    setNonQualifiedHint("");
                  }}
                  disabled={initialTournamentId !== undefined}
                  className={`${inputClass} ${focusRing} disabled:opacity-60`}
                >
                  <option value="">请选择赛事</option>
                  {tournaments.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="create-match-stage"
                    className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    阶段
                  </label>
                  <select
                    id="create-match-stage"
                    value={stageMode}
                    onChange={(e) => {
                      setStageMode(e.target.value);
                      setHomeTeamId("");
                      setAwayTeamId("");
                      setSubmitError("");
                    }}
                    className={`${inputClass} ${focusRing}`}
                  >
                    <option value="custom">小组赛（自定义）</option>
                    {KNOCKOUT_STAGES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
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

              {stageMode === "custom" && (
                <div>
                  <label
                    htmlFor="create-match-custom-stage"
                    className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    小组赛阶段名称
                  </label>
                  <input
                    id="create-match-custom-stage"
                    value={customStage}
                    onChange={(e) => {
                      setCustomStage(e.target.value);
                      setSubmitError("");
                    }}
                    placeholder="如：小组赛 A 组"
                    maxLength={100}
                    className={`${inputClass} ${focusRing}`}
                  />
                </div>
              )}

              {tournamentId !== "" && stageMode !== "custom" && (
                <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {filterMode === "qualified"
                      ? "仅显示晋级候选球队"
                      : "显示赛事全部球队"}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setFilterMode((m) =>
                        m === "qualified" ? "all" : "qualified",
                      )
                    }
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${focusRing} ${
                      filterMode === "qualified"
                        ? "bg-emerald-600 text-white"
                        : "border border-slate-300 text-slate-600 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700"
                    }`}
                  >
                    {filterMode === "qualified"
                      ? "切换为全部球队"
                      : "切回晋级候选"}
                  </button>
                </div>
              )}

              {qualified && qualified.pendingCount > 0 && (
                <p
                  role="status"
                  className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[12px] font-medium text-amber-800 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-300"
                >
                  {qualified.pendingMessage}
                </p>
              )}
              {stageLocked && stageMode !== "custom" && qualified === null && (
                <p
                  role="status"
                  className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[12px] font-medium text-amber-800 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-300"
                >
                  正在加载晋级候选...
                </p>
              )}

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
