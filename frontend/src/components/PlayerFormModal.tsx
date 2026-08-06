"use client";

import { useState } from "react";
import { apiPatch, apiPost } from "@/lib/api.client";
import { ApiError } from "@/lib/api-error";
import type { Player, PlayerPosition } from "@/lib/types";
import { focusRing } from "@/lib/focus-ring";

const POSITION_OPTIONS: Array<{ value: PlayerPosition; label: string }> = [
  { value: "GK", label: "门将（GK）" },
  { value: "DF", label: "后卫（DF）" },
  { value: "MF", label: "中场（MF）" },
  { value: "FW", label: "前锋（FW）" },
];

const inputClass =
  "w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder-slate-500";

export function PlayerFormModal({
  teamId,
  initial,
  onClose,
  onSaved,
}: {
  teamId: number;
  initial: Player | null;
  onClose: () => void;
  onSaved: (player: Player) => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [position, setPosition] = useState<PlayerPosition>(
    initial?.position ?? "MF",
  );
  const [number, setNumber] = useState(initial ? String(initial.number) : "");
  const [isStarter, setIsStarter] = useState(initial?.isStarter ?? false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("请输入球员姓名");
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
      if (initial) {
        body = await apiPatch<{ data: Player }>(
          `/api/admin/players/${initial.id}`,
          {
            name: trimmed,
            position,
            number: num,
            isStarter,
          },
        );
      } else {
        body = await apiPost<{ data: Player }>("/api/admin/players", {
          teamId,
          name: trimmed,
          position,
          number: num,
          isStarter,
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
              所属球队不可变更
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
                htmlFor="player-name"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                姓名
              </label>
              <input
                id="player-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="如：张三"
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
