"use client";

import { useState } from "react";
import { apiPatch, apiPost } from "@/lib/api.client";
import { ApiError } from "@/lib/api-error";
import type { Team } from "@/lib/types";
import { focusRing } from "@/lib/focus-ring";

const inputClass =
  "w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder-slate-500";

export function TeamFormModal({
  initial,
  onClose,
  onSaved,
}: {
  initial: Team | null;
  onClose: () => void;
  onSaved: (team: Team) => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [shortName, setShortName] = useState(initial?.shortName ?? "");
  const [logoUrl, setLogoUrl] = useState(initial?.logoUrl ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("请输入队名");
      return;
    }
    if (trimmed.length > 100) {
      setError("队名不能超过 100 个字符");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      let body: { data: Team };
      if (initial) {
        body = await apiPatch<{ data: Team }>(
          `/api/admin/teams/${initial.id}`,
          {
            name: trimmed,
            shortName: shortName.trim(),
            logoUrl: logoUrl.trim() || null,
          },
        );
      } else {
        body = await apiPost<{ data: Team }>("/api/admin/teams", {
          name: trimmed,
          ...(shortName.trim() ? { shortName: shortName.trim() } : {}),
          ...(logoUrl.trim() ? { logoUrl: logoUrl.trim() } : {}),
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
            {initial ? "编辑球队" : "新建球队"}
          </h2>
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
                htmlFor="team-name"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                队名
              </label>
              <input
                id="team-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="如：红狼"
                maxLength={100}
                className={`${inputClass} ${focusRing}`}
              />
            </div>
            <div>
              <label
                htmlFor="team-short-name"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                简称
              </label>
              <input
                id="team-short-name"
                value={shortName}
                onChange={(e) => setShortName(e.target.value)}
                placeholder="如：RED"
                maxLength={20}
                className={`${inputClass} ${focusRing}`}
              />
            </div>
            <div>
              <label
                htmlFor="team-logo-url"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                队徽 URL
              </label>
              <input
                id="team-logo-url"
                value={logoUrl}
                onChange={(e) => setLogoUrl(e.target.value)}
                placeholder="https://...（可选）"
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
              disabled={submitting}
              className={`flex-1 rounded-full bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 ${focusRing}`}
            >
              {submitting ? "保存中..." : initial ? "保存修改" : "创建球队"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
