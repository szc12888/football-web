"use client";

import { useState } from "react";
import { apiPatch, apiPost } from "@/lib/api.client";
import { ApiError } from "@/lib/api-error";
import type { Tournament } from "@/lib/types";
import { focusRing } from "@/lib/focus-ring";

const inputClass =
  "w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder-slate-500";

/** 017b：新建/编辑赛事弹窗（编辑模式传 initial，提交 PATCH）。 */
export function TournamentFormModal({
  onClose,
  onCreated,
  initial,
}: {
  onClose: () => void;
  onCreated: (tournament: Tournament) => void;
  initial?: Tournament;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [year, setYear] = useState(initial?.year ?? "");
  const [country, setCountry] = useState(initial?.country ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError("请输入赛事名称");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const payload = {
        name: trimmed,
        ...(year.trim() ? { year: year.trim() } : {}),
        ...(country.trim() ? { country: country.trim() } : {}),
      };
      const body = initial
        ? await apiPatch<{ data: Tournament }>(
            `/api/admin/tournaments/${initial.id}`,
            payload,
          )
        : await apiPost<{ data: Tournament }>(
            "/api/admin/tournaments",
            payload,
          );
      onCreated(body.data);
    } catch (err) {
      if (err instanceof ApiError && err.code === "TOURNAMENT_NAME_TAKEN") {
        setError("赛事名称已存在");
      } else {
        setError(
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
        className="w-full max-w-sm overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            {initial ? "修改赛事信息" : "新建赛事"}
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {initial
              ? "更新赛事名称、年份或举办国"
              : "创建独立赛事（如 2025 世界杯），随后可添加球队与比赛"}
          </p>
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
                htmlFor="create-tournament-name"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                赛事名称
              </label>
              <input
                id="create-tournament-name"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setError("");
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
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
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
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  placeholder="如：中国"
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
              disabled={submitting}
              className={`flex-1 rounded-full bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 ${focusRing}`}
            >
              {submitting
                ? initial
                  ? "保存中..."
                  : "创建中..."
                : initial
                  ? "保存"
                  : "创建赛事"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
