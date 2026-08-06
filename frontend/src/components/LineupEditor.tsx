"use client";

import { useCallback, useEffect, useState } from "react";
import { apiPost, apiPut } from "@/lib/api.client";
import { ApiError } from "@/lib/api-error";
import type { Match, MatchLineup, Player, TeamDetail } from "@/lib/types";
import { ErrorState } from "@/components/ErrorState";
import { focusRing } from "@/lib/focus-ring";

const MAX_STARTERS = 11;

const POSITIONS = ["GK", "DF", "MF", "FW"] as const;

const SEARCH_DEBOUNCE_MS = 300;

type PlayerSearchItem = {
  id: number;
  name: string;
  summary: Array<{
    tournamentName: string;
    teamName: string;
    number: number;
    position: string;
  }>;
};

/** 内联"添加球员"表单：自动绑定当前比赛赛事 + 该队；姓名支持搜索已有档案复用或新建。 */
function AddPlayerForm({
  tournamentId,
  teamId,
  onAdded,
}: {
  tournamentId: number;
  teamId: number;
  onAdded: (p: Player) => void;
}) {
  const [name, setName] = useState("");
  const [position, setPosition] = useState<(typeof POSITIONS)[number]>("MF");
  const [number, setNumber] = useState("");
  const [isStarter, setIsStarter] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [results, setResults] = useState<PlayerSearchItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const [selectedArchive, setSelectedArchive] =
    useState<PlayerSearchItem | null>(null);

  /* eslint-disable react-hooks/set-state-in-effect -- 防抖搜索需同步重置 */
  useEffect(() => {
    if (selectedArchive) {
      setResults([]);
      setSearching(false);
      return;
    }
    const trimmed = name.trim();
    if (!trimmed) {
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = setTimeout(() => {
      fetch(`/api/players?q=${encodeURIComponent(trimmed)}`)
        .then((res) => (res.ok ? res.json() : { data: [] }))
        .then((body: { data: PlayerSearchItem[] }) => setResults(body.data))
        .catch(() => setResults([]))
        .finally(() => setSearching(false));
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [name, selectedArchive]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const pickArchive = (item: PlayerSearchItem) => {
    setSelectedArchive(item);
    setName(item.name);
    setShowOptions(false);
    setError("");
  };

  const pickNew = () => {
    setSelectedArchive(null);
    setShowOptions(false);
  };

  const submit = async () => {
    if (busy) return;
    const trimmed = name.trim();
    const num = Number(number);
    if (!trimmed) {
      setError("请输入球员姓名");
      return;
    }
    if (!Number.isInteger(num) || num < 1 || num > 99) {
      setError("号码须为 1-99 的整数");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const body = await apiPost<{ data: Player }>("/api/admin/players", {
        tournamentId,
        teamId,
        name: trimmed,
        position,
        number: num,
        isStarter,
        ...(selectedArchive ? { playerId: selectedArchive.id } : {}),
      });
      onAdded(body.data);
      setName("");
      setNumber("");
      setIsStarter(false);
      setSelectedArchive(null);
      setResults([]);
    } catch (err) {
      if (err instanceof ApiError && err.code === "PLAYER_NUMBER_TAKEN") {
        setError("该队此号码已被占用");
      } else {
        setError(
          err instanceof ApiError || err instanceof Error
            ? err.message
            : "网络错误，请重试",
        );
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-2 space-y-2 rounded-xl border border-emerald-600/30 bg-emerald-50/50 p-3 dark:border-emerald-500/30 dark:bg-emerald-500/5">
      {error && (
        <p
          role="alert"
          className="text-[12px] font-medium text-rose-600 dark:text-rose-400"
        >
          {error}
        </p>
      )}
      <div className="relative">
        <input
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setSelectedArchive(null);
            setShowOptions(true);
            setError("");
          }}
          onFocus={() => setShowOptions(true)}
          placeholder="输入姓名搜索已有球员，或直接输入新建"
          aria-label="球员姓名"
          maxLength={100}
          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[13px] focus:border-emerald-500 focus:outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-white"
        />
        {showOptions && name.trim() && !selectedArchive && (
          <ul
            role="listbox"
            aria-label="球员档案候选"
            className="absolute z-10 mt-1 max-h-48 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-800"
          >
            {searching && (
              <li className="px-3 py-2 text-[12px] text-slate-400">
                搜索中...
              </li>
            )}
            {!searching && results.length === 0 && (
              <li
                role="option"
                aria-selected="false"
                className="cursor-pointer px-3 py-2 text-[12px] text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-700"
                onClick={pickNew}
              >
                + 新增球员（创建新档案）
              </li>
            )}
            {results.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected="false"
                  onClick={() => pickArchive(item)}
                  className="block w-full px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-700"
                >
                  <span className="block text-[13px] font-medium text-slate-900 dark:text-white">
                    {item.name}
                    {item.summary.length === 0 && (
                      <span className="ml-1 text-[11px] font-normal text-slate-400">
                        （无参赛记录）
                      </span>
                    )}
                  </span>
                  {item.summary.length > 0 && (
                    <span className="mt-0.5 block truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {item.summary
                        .slice(0, 2)
                        .map(
                          (s) =>
                            `${s.tournamentName}/${s.teamName} #${s.number} ${s.position}`,
                        )
                        .join("；")}
                      {item.summary.length > 2
                        ? `；等 ${item.summary.length} 条记录`
                        : ""}
                    </span>
                  )}
                </button>
              </li>
            ))}
            {!searching && results.length > 0 && (
              <li>
                <button
                  type="button"
                  onClick={pickNew}
                  className="block w-full border-t border-slate-100 px-3 py-2 text-left text-[12px] font-medium text-emerald-700 hover:bg-slate-50 dark:border-slate-700 dark:text-emerald-400 dark:hover:bg-slate-700"
                >
                  + 新增球员（创建新档案）
                </button>
              </li>
            )}
          </ul>
        )}
      </div>
      <div className="grid grid-cols-3 gap-2">
        <select
          value={position}
          onChange={(e) =>
            setPosition(e.target.value as (typeof POSITIONS)[number])
          }
          aria-label="位置"
          className="rounded-lg border border-slate-200 bg-white px-1.5 py-1.5 text-[13px] focus:border-emerald-500 focus:outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-white"
        >
          {POSITIONS.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <input
          value={number}
          onChange={(e) => {
            setNumber(e.target.value);
            setError("");
          }}
          placeholder="号码"
          aria-label="号码"
          inputMode="numeric"
          maxLength={2}
          className="rounded-lg border border-slate-200 bg-white px-1.5 py-1.5 text-[13px] focus:border-emerald-500 focus:outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-white"
        />
        <label className="flex cursor-pointer items-center justify-center gap-1 text-[12px] font-medium text-slate-600 dark:text-slate-300">
          <input
            type="checkbox"
            checked={isStarter}
            onChange={(e) => setIsStarter(e.target.checked)}
            className="accent-emerald-600"
          />
          首发
        </label>
      </div>
      <button
        type="button"
        onClick={() => void submit()}
        disabled={busy}
        className={`w-full rounded-full bg-emerald-600 px-3 py-1.5 text-[13px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 ${focusRing}`}
      >
        {busy ? "添加中..." : "添加球员"}
      </button>
    </div>
  );
}

function PlayerGroup({
  title,
  players,
  selected,
  locked,
  onToggle,
  tournamentId,
  teamId,
  onPlayerAdded,
  onPlayerRemoved,
}: {
  title: string;
  players: Player[];
  selected: ReadonlySet<number>;
  locked: boolean;
  onToggle: (id: number) => void;
  tournamentId: number;
  teamId: number;
  onPlayerAdded: (p: Player) => void;
  onPlayerRemoved: (id: number) => void;
}) {
  const count = players.filter((p) => selected.has(p.id)).length;
  const [adding, setAdding] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null);
  const [deleteError, setDeleteError] = useState("");

  const confirmDelete = async (id: number) => {
    setDeleteError("");
    try {
      const res = await fetch(`/api/admin/players/${id}?cascade=1`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: { message?: string } | null;
        } | null;
        setDeleteError(body?.error?.message || "删除失败，请重试");
        setPendingDeleteId(null);
        return;
      }
      onPlayerRemoved(id);
      setPendingDeleteId(null);
    } catch {
      setDeleteError("网络错误，请重试");
      setPendingDeleteId(null);
    }
  };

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
      {deleteError && (
        <p
          role="alert"
          className="mt-1.5 text-[12px] font-medium text-rose-600 dark:text-rose-400"
        >
          {deleteError}
        </p>
      )}
      {players.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 px-3 py-4 text-center text-[13px] text-slate-400 dark:border-slate-600 dark:text-slate-500">
          暂无球员数据
        </p>
      ) : (
        <div className="mt-2 space-y-1.5">
          {players.map((p) => {
            const checked = selected.has(p.id);
            const disabled = locked || (!checked && count >= MAX_STARTERS);
            const confirming = pendingDeleteId === p.id;
            return (
              <div
                key={p.id}
                className={`flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 transition-colors dark:border-slate-700 dark:bg-slate-800 ${
                  confirming ? "border-rose-300 dark:border-rose-800" : ""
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
                {!locked &&
                  (confirming ? (
                    <span className="flex flex-none items-center gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          void confirmDelete(p.id);
                        }}
                        className={`rounded-full bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-rose-700 ${focusRing}`}
                      >
                        确认
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          setPendingDeleteId(null);
                        }}
                        className={`rounded-full border border-slate-300 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700 ${focusRing}`}
                      >
                        取消
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        setPendingDeleteId(p.id);
                      }}
                      aria-label={`删除 ${p.name}`}
                      className={`flex-none rounded-lg px-2 py-1 text-[11px] font-semibold text-rose-600 transition-colors hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/30 ${focusRing}`}
                    >
                      删除
                    </button>
                  ))}
              </div>
            );
          })}
        </div>
      )}
      {!locked && (
        <div className="mt-2">
          {adding ? (
            <AddPlayerForm
              tournamentId={tournamentId}
              teamId={teamId}
              onAdded={(p) => {
                onPlayerAdded(p);
                setAdding(false);
              }}
            />
          ) : (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className={`rounded-full border border-emerald-600/50 px-3 py-1.5 text-[13px] font-semibold text-emerald-700 transition-colors hover:bg-emerald-50 dark:border-emerald-500/40 dark:text-emerald-400 dark:hover:bg-emerald-500/10 ${focusRing}`}
            >
              + 添加球员
            </button>
          )}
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
                tournamentId={match.tournamentId}
                teamId={match.homeTeamId}
                onPlayerAdded={(p) => setHome((prev) => [...prev, p])}
                onPlayerRemoved={(id) => {
                  setHome((prev) => prev.filter((p) => p.id !== id));
                  setSelected(
                    (prev) => new Set([...prev].filter((x) => x !== id)),
                  );
                }}
              />
              <PlayerGroup
                title={`客队 · ${teamNames.away}`}
                players={away}
                selected={selected}
                locked={locked}
                onToggle={togglePlayer}
                tournamentId={match.tournamentId}
                teamId={match.awayTeamId}
                onPlayerAdded={(p) => setAway((prev) => [...prev, p])}
                onPlayerRemoved={(id) => {
                  setAway((prev) => prev.filter((p) => p.id !== id));
                  setSelected(
                    (prev) => new Set([...prev].filter((x) => x !== id)),
                  );
                }}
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
