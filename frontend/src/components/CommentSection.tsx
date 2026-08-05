"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useUser } from "@/lib/auth-context";
import { apiGet, apiPost, apiDelete } from "@/lib/api.client";
import type { CommentItem, CommentListResponse } from "@/lib/types";
import { focusRing } from "@/lib/focus-ring";

const MAX_COMMENT_LENGTH = 500;
const PAGE_SIZE = 10;

function pad(number: number): string {
  return number < 10 ? `0${number}` : String(number);
}

// 相对时间：1 分钟内"刚刚"，超过 7 天显示绝对日期
function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const diffMs = Date.now() - date.getTime();
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return "刚刚";
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} 天前`;
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// 分页页码序列：页数多时保留首尾 + 当前页附近，中间用省略号折叠
function getPageNumbers(
  current: number,
  totalPages: number,
): Array<number | "ellipsis"> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const candidates = [
    1,
    2,
    current - 1,
    current,
    current + 1,
    totalPages - 1,
    totalPages,
  ];
  const sorted = candidates
    .filter((p) => p >= 1 && p <= totalPages)
    .sort((a, b) => a - b);
  const result: Array<number | "ellipsis"> = [];
  let previous = 0;
  sorted.forEach((p) => {
    if (p - previous > 1) result.push("ellipsis");
    result.push(p);
    previous = p;
  });
  return result;
}

function Spinner({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      className={`animate-spin ${className}`}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <circle
        className="opacity-25"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="4"
      />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
      />
    </svg>
  );
}

export function CommentSection({ matchId }: { matchId: number }) {
  const { user, loading: userLoading } = useUser();
  const [items, setItems] = useState<CommentItem[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [retryCount, setRetryCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [actionError, setActionError] = useState("");
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setError("");
    apiGet<CommentListResponse>(
      `/api/matches/${matchId}/comments?page=${page}&pageSize=${PAGE_SIZE}`,
    )
      .then((res) => {
        if (cancelled) return;
        // 删除后回退：当前页为空且不在第 1 页 → 回退一页（effect 重触发）
        if (res.data.length === 0 && page > 1) {
          setPage(page - 1);
          return;
        }
        setItems(res.data);
        setTotal(res.pagination.total);
      })
      .catch(() => {
        if (cancelled) return;
        setError("评论加载失败，请重试");
        setItems(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [matchId, page, reloadKey, retryCount]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const content = draft.trim();
    if (content.length === 0) {
      setSubmitError("评论内容不能为空");
      return;
    }
    if (content.length > MAX_COMMENT_LENGTH) {
      setSubmitError(`评论内容不能超过 ${MAX_COMMENT_LENGTH} 字`);
      return;
    }
    if (submitting) return;
    setSubmitting(true);
    setSubmitError("");
    try {
      await apiPost<{ data: CommentItem }>(`/api/matches/${matchId}/comments`, {
        content,
      });
      setDraft("");
      // 发布成功回到第 1 页并重拉（reloadKey 保证已在第 1 页时也刷新）
      setPage(1);
      setReloadKey((n) => n + 1);
    } catch (err) {
      setSubmitError(
        err instanceof Error && err.message
          ? err.message
          : "发表失败，请稍后重试",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: number) {
    if (pendingDeleteId !== null) return;
    setPendingDeleteId(id);
    setActionError("");
    try {
      await apiDelete(`/api/comments/${id}`);
      // 软删除后重拉当前页（后端返回 content:null 占位），不做本地 filter；
      // 若删除后当前页为空且 page>1，effect 内自动回退一页
      setReloadKey((n) => n + 1);
    } catch {
      setActionError("删除失败，请稍后重试");
    } finally {
      setPendingDeleteId(null);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const pageNumbers = getPageNumbers(page, totalPages);

  const canDelete = (comment: CommentItem): boolean =>
    !comment.isDeleted &&
    user !== null &&
    (user.role === "admin" || user.id === comment.author.id);

  const renderItem = (comment: CommentItem) => {
    const isDeleted = Boolean(comment.isDeleted);
    const showDelete = canDelete(comment);
    const avatarClass = isDeleted
      ? "flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-semibold text-slate-400 dark:bg-slate-800 dark:text-slate-500"
      : "flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-emerald-500 to-emerald-700 text-sm font-semibold text-white";
    return (
      <li key={comment.id} className="flex gap-3 py-4">
        <div className={avatarClass} aria-hidden="true">
          {comment.author.nickname.slice(0, 1)}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span
              className={
                isDeleted
                  ? "text-sm font-medium text-slate-400 dark:text-slate-500"
                  : "text-sm font-medium text-slate-900 dark:text-white"
              }
            >
              {comment.author.nickname}
            </span>
            <time
              className={
                isDeleted
                  ? "text-xs text-slate-400/70 dark:text-slate-600"
                  : "text-xs text-slate-400 dark:text-slate-500"
              }
            >
              {formatTime(comment.createdAt)}
            </time>
            {showDelete ? (
              <button
                type="button"
                onClick={() => handleDelete(comment.id)}
                disabled={pendingDeleteId === comment.id}
                className={`ml-auto rounded-lg px-2 py-1 text-xs font-medium text-emerald-600 transition hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-50 dark:text-emerald-400 dark:hover:bg-emerald-500/10 ${focusRing}`}
              >
                {pendingDeleteId === comment.id ? "删除中..." : "删除"}
              </button>
            ) : null}
          </div>
          {isDeleted ? (
            <p className="mt-1 text-sm italic text-slate-400 dark:text-slate-500">
              该评论已被删除
            </p>
          ) : (
            <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              {comment.content}
            </p>
          )}
        </div>
      </li>
    );
  };

  return (
    <section
      aria-label="评论区"
      className="w-full overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
    >
      <div
        className="h-1 w-full bg-gradient-to-r from-emerald-600 to-emerald-500"
        aria-hidden="true"
      />

      <div className="px-6 pb-6 pt-5">
        <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            评论区
          </h2>
          <span className="rounded-full bg-emerald-50 px-3 py-1 text-sm font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400">
            共 {total} 条
          </span>
        </header>

        {userLoading ? null : user ? (
          <form onSubmit={handleSubmit} className="mb-6" noValidate>
            <div className="relative">
              <textarea
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value);
                  if (submitError) setSubmitError("");
                }}
                rows={3}
                placeholder="说说你对这场比赛的看法..."
                aria-label="评论内容"
                className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 pr-16 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-500"
              />
              <span
                className={`absolute top-2.5 right-3 text-xs ${
                  draft.length > MAX_COMMENT_LENGTH
                    ? "font-medium text-rose-500"
                    : "text-slate-400 dark:text-slate-500"
                }`}
              >
                {draft.length}/{MAX_COMMENT_LENGTH}
              </span>
            </div>
            {submitError ? (
              <p role="alert" className="mt-2 text-sm text-rose-500">
                {submitError}
              </p>
            ) : null}
            <div className="mt-3 flex items-center justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100"
              >
                {submitting ? (
                  <span className="inline-flex items-center gap-2">
                    <Spinner className="h-4 w-4" />
                    发表中...
                  </span>
                ) : (
                  "发表评论"
                )}
              </button>
            </div>
          </form>
        ) : (
          <div className="mb-6 flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-8 dark:border-slate-700 dark:bg-slate-800/40">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              登录后可参与评论
            </p>
            <Link
              href="/login"
              className="rounded-full bg-emerald-600 px-6 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700 dark:hover:bg-emerald-500"
            >
              登录
            </Link>
          </div>
        )}

        {actionError ? (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 dark:border-rose-800 dark:bg-rose-950/30"
          >
            <p className="text-sm text-rose-700 dark:text-rose-300">
              {actionError}
            </p>
          </div>
        ) : null}

        <div aria-live="polite">
          {error ? (
            <div className="flex items-center justify-between gap-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 dark:border-rose-800 dark:bg-rose-950/30">
              <p className="text-sm text-rose-700 dark:text-rose-300">
                {error}
              </p>
              <button
                type="button"
                onClick={() => setRetryCount((n) => n + 1)}
                className="shrink-0 rounded-full border border-rose-300 px-3 py-1 text-sm font-medium text-rose-700 transition hover:bg-rose-100 dark:border-rose-700 dark:text-rose-300 dark:hover:bg-rose-900/40"
              >
                重试
              </button>
            </div>
          ) : loading ? (
            <div aria-label="评论加载中" className="space-y-5 py-1">
              {[0, 1, 2].map((row) => (
                <div key={row} className="flex gap-3">
                  <div className="h-10 w-10 shrink-0 animate-pulse rounded-full bg-slate-200 dark:bg-slate-800" />
                  <div className="min-w-0 flex-1 pt-1">
                    <div className="mb-2 h-3.5 w-24 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                    <div className="h-3.5 w-full animate-pulse rounded bg-slate-100 dark:bg-slate-800/60" />
                    <div className="mt-2 h-3.5 w-3/4 animate-pulse rounded bg-slate-100 dark:bg-slate-800/60" />
                  </div>
                </div>
              ))}
            </div>
          ) : !items || items.length === 0 ? (
            <div className="py-10">
              <p className="text-center text-sm text-slate-400 dark:text-slate-500">
                暂无评论，来抢沙发
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {items.map(renderItem)}
            </ul>
          )}
        </div>

        {totalPages > 1 ? (
          <nav
            aria-label="评论分页"
            className="mt-6 flex flex-wrap items-center justify-center gap-2"
          >
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => page > 1 && setPage(page - 1)}
              className="rounded-full bg-slate-100 px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-200 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              上一页
            </button>
            {pageNumbers.map((item, index) => {
              if (item === "ellipsis") {
                return (
                  <span
                    key={`ellipsis-${index}`}
                    className="px-1 text-sm text-slate-400"
                  >
                    …
                  </span>
                );
              }
              return (
                <button
                  key={item}
                  type="button"
                  aria-current={item === page ? "page" : undefined}
                  onClick={() => setPage(item)}
                  className={`h-9 w-9 rounded-full text-sm font-medium transition ${
                    item === page
                      ? "bg-emerald-600 font-semibold text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                  } ${focusRing}`}
                >
                  {item}
                </button>
              );
            })}
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => page < totalPages && setPage(page + 1)}
              className="rounded-full bg-slate-100 px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-200 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              下一页
            </button>
          </nav>
        ) : null}
      </div>
    </section>
  );
}
