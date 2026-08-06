"use client";

import { useCallback, useEffect, useState } from "react";
import { apiPut } from "@/lib/api.client";
import { ApiError } from "@/lib/api-error";
import type { Match, MatchLineup, Player, TeamDetail } from "@/lib/types";
import { ErrorState } from "@/components/ErrorState";
import { focusRing } from "@/lib/focus-ring";

const MAX_STARTERS = 11;

function PlayerGroup({
  title,
  players,
  selected,
  locked,
  onToggle,
}: {
  title: string;
  players: Player[];
  selected: ReadonlySet<number>;
  locked: boolean;
  onToggle: (id: number) => void;
}) {
  const count = players.filter((p) => selected.has(p.id)).length;
  return (
    <fieldset>
      <legend className="flex items-center gap-2 text-[13px] font-semibold text-slate-700 dark:text-slate-300">
        {title}
        <span
          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
            count === MAX_STARTERS
              ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400"
              : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
          }`}
        >
          {count}/{MAX_STARTERS}
        </span>
      </legend>
      {players.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 px-3 py-4 text-center text-[13px] text-slate-400 dark:border-slate-600 dark:text-slate-500">
          暂无球员数据
        </p>
      ) : (
        <div className="mt-2 space-y-1.5">
          {players.map((p) => {
            const checked = selected.has(p.id);
            const disabled = locked || (!checked && count >= MAX_STARTERS);
            return (
              <label
                key={p.id}
                className={`flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 transition-colors hover:border-emerald-600 dark:border-slate-700 dark:bg-slate-800 dark:hover:border-emerald-500 ${
                  disabled ? "cursor-not-allowed opacity-50" : ""
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={disabled}
                  onChange={() => onToggle(p.id)}
                  aria-label={`选择 ${p.name}`}
                  className={`h-4 w-4 flex-none accent-emerald-600 ${focusRing} rounded`}
                />
                <span
                  className={`flex h-7 w-7 flex-none items-center justify-center rounded-lg font-mono text-xs font-bold tabular-nums ${
                    p.position === "GK"
                      ? "border border-emerald-600/30 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400"
                      : "border border-slate-200 bg-white text-slate-500 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-400"
                  }`}
                >
                  {p.number}
                </span>
                <span className="truncate text-[13px] font-medium text-slate-900 dark:text-white">
                  {p.name}
                </span>
                <span className="ml-auto flex-none rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                  {p.position}
                </span>
              </label>
            );
          })}
        </div>
      )}
    </fieldset>
  );
}

export function LineupEditor({
  match,
  onClose,
  onSaved,
}: {
  match: Match;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [lineup, setLineup] = useState<MatchLineup | null>(null);
  const [home, setHome] = useState<Player[]>([]);
  const [away, setAway] = useState<Player[]>([]);
  const [teamNames, setTeamNames] = useState({ home: "", away: "" });
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  const locked = lineup ? lineup.matchStatus !== "scheduled" : false;

  const load = useCallback(
    async (signal: AbortSignal) => {
      setLoading(true);
      setLoadError("");
      try {
        const [lineupRes, homeRes, awayRes] = await Promise.all([
          fetch(`/api/matches/${match.id}/lineup`, { signal }),
          fetch(`/api/teams/${match.homeTeamId}`, { signal }),
          fetch(`/api/teams/${match.awayTeamId}`, { signal }),
        ]);
        if (!lineupRes.ok || !homeRes.ok || !awayRes.ok) {
          setLoadError("加载首发信息失败");
          return;
        }
        const [lineupBody, homeBody, awayBody] = (await Promise.all([
          lineupRes.json(),
          homeRes.json(),
          awayRes.json(),
        ])) as [
          { data: MatchLineup },
          { data: TeamDetail },
          { data: TeamDetail },
        ];
        setLineup(lineupBody.data);
        const homeGroup = (homeBody.data.players ?? []).find(
          (g) => g.tournamentId === match.tournamentId,
        );
        const awayGroup = (awayBody.data.players ?? []).find(
          (g) => g.tournamentId === match.tournamentId,
        );
        setHome(homeGroup?.players ?? []);
        setAway(awayGroup?.players ?? []);
        setTeamNames({
          home: homeBody.data.name ?? "",
          away: awayBody.data.name ?? "",
        });
        setSelected(new Set(lineupBody.data.starters.map((p) => p.id)));
      } catch (e) {
        if (e instanceof Error && e.name === "AbortError") return;
        setLoadError("加载首发信息失败");
      } finally {
        setLoading(false);
      }
    },
    [match.id, match.tournamentId, match.homeTeamId, match.awayTeamId],
  );

  useEffect(() => {
    const ac = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(ac.signal);
    return () => ac.abort();
  }, [load]);

  const togglePlayer = (id: number) => {
    if (locked) return;
    setSubmitError("");
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
        return next;
      }
      const team = home.some((p) => p.id === id) ? home : away;
      const count = team.filter((p) => next.has(p.id)).length;
      if (count >= MAX_STARTERS) return prev;
      next.add(id);
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (locked || submitting) return;
    setSubmitting(true);
    setSubmitError("");
    const orderMap = new Map<number, number>();
    [...home, ...away].forEach((p, i) => orderMap.set(p.id, i));
    const starterPlayerIds = [...selected].sort(
      (a, b) => (orderMap.get(a) ?? 0) - (orderMap.get(b) ?? 0),
    );
    try {
      await apiPut(`/api/admin/matches/${match.id}/lineup`, {
        starterPlayerIds,
      });
      onSaved();
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.code === "MATCH_LINEUP_LOCKED") {
        // 服务端判定的开赛锁定：本地显式切锁定态，禁用表单并提示
        setLineup((prev) =>
          prev ? { ...prev, matchStatus: "in_progress" } : prev,
        );
        setSubmitError("");
      } else {
        setSubmitError(
          err instanceof ApiError || err instanceof Error
            ? err.message
            : "提交失败，请重试",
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
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            编辑首发
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            #{match.id} · {teamNames.home} vs {teamNames.away}
          </p>
        </div>

        {loading ? (
          <div className="space-y-3 px-5 py-6">
            <div className="h-20 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
            <div className="h-20 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
          </div>
        ) : loadError ? (
          <div className="px-5 py-6">
            <ErrorState
              message={loadError}
              onRetry={() => void load(new AbortController().signal)}
            />
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="max-h-[55vh] space-y-5 overflow-y-auto px-5 py-4">
              {locked && (
                <p
                  role="alert"
                  className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[12px] font-medium text-amber-800 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-300"
                >
                  比赛已开赛，首发已锁定
                </p>
              )}
              {submitError && (
                <p
                  role="alert"
                  className="text-[13px] font-semibold text-rose-600 dark:text-rose-400"
                >
                  {submitError}
                </p>
              )}
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  每队最多选择 {MAX_STARTERS} 人
                </span>
                <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  已选 {selected.size} 人
                </span>
              </div>
              <PlayerGroup
                title={`主队 · ${teamNames.home}`}
                players={home}
                selected={selected}
                locked={locked}
                onToggle={togglePlayer}
              />
              <PlayerGroup
                title={`客队 · ${teamNames.away}`}
                players={away}
                selected={selected}
                locked={locked}
                onToggle={togglePlayer}
              />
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
                disabled={locked || submitting}
                className={`flex-1 rounded-full bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 ${focusRing}`}
              >
                {submitting ? "保存中..." : "保存首发"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
