"use client";

import { useEffect, useState } from "react";
import { apiPatch, apiPost } from "@/lib/api.client";
import { ApiError } from "@/lib/api-error";
import type {
  Player,
  PlayerPosition,
  PlayerSearchItem,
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

const SEARCH_DEBOUNCE_MS = 300;

export function PlayerFormModal({
  teamId,
  teamName,
  initial,
  onClose,
  onSaved,
}: {
  teamId: number;
  teamName?: string;
  initial: Pick<
    Player,
    "id" | "teamId" | "name" | "position" | "number" | "isStarter" | "photoUrl"
  > | null;
  onClose: () => void;
  onSaved: (player: Player) => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [photoUrl, setPhotoUrl] = useState(initial?.photoUrl ?? "");
  const [position, setPosition] = useState<PlayerPosition>(
    initial?.position ?? "MF",
  );
  const [number, setNumber] = useState(initial ? String(initial.number) : "");
  const [isStarter, setIsStarter] = useState(initial?.isStarter ?? false);
  const [tournamentId, setTournamentId] = useState<number | null>(null);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [searchResults, setSearchResults] = useState<PlayerSearchItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedArchive, setSelectedArchive] =
    useState<PlayerSearchItem | null>(null);
  const [showOptions, setShowOptions] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (initial) return;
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
  }, [initial]);

  /* eslint-disable react-hooks/set-state-in-effect -- 防抖搜索需要同步重置搜索结果 */
  useEffect(() => {
    if (initial || selectedArchive) {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    const trimmed = name.trim();
    if (!trimmed) {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = setTimeout(() => {
      fetch(`/api/players?q=${encodeURIComponent(trimmed)}`)
        .then((res) => (res.ok ? res.json() : { data: [] }))
        .then((body: { data: PlayerSearchItem[] }) =>
          setSearchResults(body.data),
        )
        .catch(() => setSearchResults([]))
        .finally(() => setSearching(false));
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [name, selectedArchive, initial]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const pickArchive = (item: PlayerSearchItem) => {
    setSelectedArchive(item);
    setName(item.name);
    setShowOptions(false);
  };

  const pickNew = () => {
    setSelectedArchive(null);
    setShowOptions(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("请输入球员姓名");
      return;
    }
    if (!initial && tournamentId === null) {
      setError("请选择参赛赛事");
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
      let body: { data: Player };
      const photo = photoUrl.trim();
      if (initial) {
        body = await apiPatch<{ data: Player }>(
          `/api/admin/players/${initial.id}`,
          {
            name: trimmed,
            position,
            number: num,
            isStarter,
            ...(photo ? { photoUrl: photo } : {}),
          },
        );
      } else {
        body = await apiPost<{ data: Player }>("/api/admin/players", {
          tournamentId,
          teamId,
          name: trimmed,
          position,
          number: num,
          isStarter,
          ...(photo ? { photoUrl: photo } : {}),
          ...(selectedArchive ? { playerId: selectedArchive.id } : {}),
        });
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
            {initial ? "编辑球员" : "添加球员"}
          </h2>
          {initial && (
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              所属球队与赛事不可变更
            </p>
          )}
          {!initial && teamName && (
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              所属队伍：{teamName}（不可变更）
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
            {!initial && (
              <div>
                <label
                  htmlFor="player-tournament"
                  className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  参赛赛事
                </label>
                <select
                  id="player-tournament"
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
            )}
            <div>
              <label
                htmlFor="player-name"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                姓名
              </label>
              <input
                id="player-name"
                value={name}
                disabled={initial !== null}
                onChange={(e) => {
                  setName(e.target.value);
                  setSelectedArchive(null);
                  setShowOptions(true);
                }}
                onFocus={() => setShowOptions(true)}
                onBlur={() => {
                  setTimeout(() => setShowOptions(false), 150);
                }}
                placeholder={
                  initial ? name : "输入名字搜索已有档案，或直接输入新名字"
                }
                className={`${inputClass} ${focusRing} ${initial ? "opacity-60" : ""}`}
              />
              {!initial && showOptions && (
                <div className="mt-2 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
                  {searching && (
                    <p className="border-b border-slate-100 px-3.5 py-2.5 text-[12px] text-slate-400 dark:border-slate-800 dark:text-slate-500">
                      搜索中...
                    </p>
                  )}
                  {!searching &&
                    searchResults.length === 0 &&
                    name.trim() !== "" && (
                      <p className="border-b border-slate-100 px-3.5 py-2.5 text-[12px] text-slate-400 dark:border-slate-800 dark:text-slate-500">
                        未找到同名档案
                      </p>
                    )}
                  {searchResults.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        pickArchive(item);
                      }}
                      className="block w-full border-b border-slate-100 px-3.5 py-2.5 text-left transition-colors hover:bg-emerald-50 dark:border-slate-800 dark:hover:bg-emerald-500/10"
                    >
                      <span className="block text-[13px] font-semibold text-slate-900 dark:text-white">
                        {item.name}
                      </span>
                      {item.summary.length === 0 ? (
                        <span className="mt-0.5 block text-[11px] text-slate-400 dark:text-slate-500">
                          暂无参赛记录
                        </span>
                      ) : (
                        <span className="mt-0.5 line-clamp-3 block">
                          {item.summary.slice(0, 3).map((s, i) => (
                            <span
                              key={i}
                              className="block text-[11px] text-slate-500 dark:text-slate-400"
                            >
                              {s.tournamentName}/{s.teamName} #{s.number}{" "}
                              {s.position}
                            </span>
                          ))}
                          {item.summary.length > 3 && (
                            <span className="block text-[11px] text-slate-400 dark:text-slate-500">
                              …共 {item.summary.length} 项参赛记录
                            </span>
                          )}
                        </span>
                      )}
                    </button>
                  ))}
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      pickNew();
                    }}
                    className="flex w-full items-center gap-2 bg-emerald-50 px-3.5 py-2.5 text-left transition-colors hover:bg-emerald-100 dark:bg-emerald-500/10 dark:hover:bg-emerald-500/20"
                  >
                    <span
                      className="flex h-5 w-5 flex-none items-center justify-center rounded-full bg-emerald-600 text-xs font-bold text-white"
                      aria-hidden="true"
                    >
                      +
                    </span>
                    <span className="text-[13px] font-semibold text-emerald-700 dark:text-emerald-400">
                      新增球员（创建新档案）
                    </span>
                  </button>
                </div>
              )}
            </div>
            <div>
              <label
                htmlFor="player-photo-url"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                照片链接
              </label>
              <input
                id="player-photo-url"
                value={photoUrl}
                onChange={(e) => setPhotoUrl(e.target.value)}
                placeholder="https://...（可选）"
                className={`${inputClass} ${focusRing}`}
              />
            </div>
            <div>
              <label
                htmlFor="player-position"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                位置
              </label>
              <select
                id="player-position"
                value={position}
                onChange={(e) => setPosition(e.target.value as PlayerPosition)}
                className={`${inputClass} ${focusRing}`}
              >
                {POSITION_OPTIONS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="player-number"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                号码
              </label>
              <input
                id="player-number"
                type="number"
                min={1}
                max={99}
                value={number}
                onChange={(e) => setNumber(e.target.value)}
                placeholder="1-99"
                className={`${inputClass} ${focusRing}`}
              />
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
              {submitting ? "保存中..." : initial ? "保存修改" : "创建球员"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
