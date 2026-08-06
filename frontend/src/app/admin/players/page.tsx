"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useUser } from "@/lib/auth-context";
import { apiDelete } from "@/lib/api.client";
import { ApiError } from "@/lib/api-error";
import type { AdminPlayerArchive, Pagination } from "@/lib/types";
import { PhotoAvatar } from "@/components/PhotoAvatar";
import { PlayerArchiveModal } from "@/components/PlayerArchiveModal";
import { PlayerLinksModal } from "@/components/PlayerLinksModal";
import { ErrorState } from "@/components/ErrorState";
import { focusRing } from "@/lib/focus-ring";

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 300;

const smallBtn = `rounded-full border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 ${focusRing}`;
const dangerBtn = `rounded-full border border-rose-200 px-3 py-1 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-50 dark:border-rose-800 dark:text-rose-400 dark:hover:bg-rose-950/30 ${focusRing}`;

export default function AdminPlayersPage() {
  const router = useRouter();
  const { user, loading: userLoading } = useUser();

  const [archives, setArchives] = useState<AdminPlayerArchive[]>([]);
  const [pagination, setPagination] = useState<Pagination>({
    page: 1,
    pageSize: PAGE_SIZE,
    total: 0,
  });
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState("");

  const [searchInput, setSearchInput] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);

  const [archiveModal, setArchiveModal] = useState<
    { mode: "create" } | { mode: "edit"; player: AdminPlayerArchive } | null
  >(null);
  const [linksPlayerId, setLinksPlayerId] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<AdminPlayerArchive | null>(null);
  const [cascade, setCascade] = useState(false);
  const [confirmError, setConfirmError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [toast, setToast] = useState<{
    msg: string;
    type: "success" | "error";
  } | null>(null);

  useEffect(() => {
    if (!userLoading && (!user || user.role !== "admin")) router.push("/");
  }, [user, userLoading, router]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(searchInput.trim());
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchArchives = useCallback(async () => {
    setListLoading(true);
    setListError("");
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(PAGE_SIZE),
      });
      if (q) params.set("q", q);
      const res = await fetch(`/api/admin/players?${params.toString()}`);
      if (!res.ok) throw new Error();
      const body = (await res.json()) as {
        data: AdminPlayerArchive[];
        pagination: Pagination;
      };
      setArchives(body.data);
      setPagination(body.pagination);
    } catch {
      setListError("加载球员档案失败");
    } finally {
      setListLoading(false);
    }
  }, [page, q]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchArchives();
  }, [fetchArchives]);

  const showToast = (msg: string, type: "success" | "error") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 2600);
  };

  const openConfirm = (player: AdminPlayerArchive) => {
    setCascade(false);
    setConfirmError("");
    setConfirm(player);
  };

  const closeConfirm = () => {
    setConfirm(null);
    setCascade(false);
    setConfirmError("");
  };

  const handleConfirmDelete = async () => {
    if (!confirm || deleting) return;
    setDeleting(true);
    setConfirmError("");
    try {
      const path = cascade
        ? `/api/admin/players/${confirm.id}?cascade=1`
        : `/api/admin/players/${confirm.id}`;
      await apiDelete(path);
      setConfirm(null);
      setCascade(false);
      showToast("已删除档案", "success");
      void fetchArchives();
    } catch (err) {
      if (err instanceof ApiError && err.code === "PLAYER_IN_USE") {
        setCascade(true);
        setConfirmError(
          err.message || "该球员存在于首发或关联中，确认后级联清除",
        );
      } else {
        setConfirmError(
          err instanceof ApiError || err instanceof Error
            ? err.message
            : "网络错误，请重试",
        );
      }
    } finally {
      setDeleting(false);
    }
  };

  if (userLoading)
    return (
      <div className="flex min-h-[calc(100vh-57px)] items-center justify-center">
        <div className="h-8 w-32 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
      </div>
    );
  if (!user || user.role !== "admin") return null;

  const totalPages = Math.max(
    1,
    Math.ceil(pagination.total / pagination.pageSize),
  );
  const linksPlayer = archives.find((a) => a.id === linksPlayerId) ?? null;

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:py-14">
      <header className="mb-6 flex flex-wrap items-center gap-3">
        <div className="h-2 w-2 rounded-full bg-emerald-600" />
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          球员管理
        </h1>
        <button
          onClick={() => setArchiveModal({ mode: "create" })}
          className={`ml-auto rounded-full bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 ${focusRing}`}
        >
          新增档案
        </button>
      </header>

      <input
        type="search"
        value={searchInput}
        onChange={(e) => setSearchInput(e.target.value)}
        placeholder="搜索球员姓名..."
        aria-label="搜索球员"
        className={`mb-4 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder-slate-500 ${focusRing}`}
      />

      {listLoading && (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="h-16 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800"
            />
          ))}
        </div>
      )}
      {listError && (
        <ErrorState message={listError} onRetry={() => void fetchArchives()} />
      )}
      {!listLoading && !listError && archives.length === 0 && (
        <p className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
          {q ? "没有匹配的球员档案" : "暂无球员档案，点击「新增档案」创建"}
        </p>
      )}

      {!listLoading && !listError && archives.length > 0 && (
        <div className="space-y-3">
          {archives.map((player) => (
            <div
              key={player.id}
              className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="h-1 bg-emerald-600" />
              <div className="flex flex-wrap items-center gap-3 px-5 py-4">
                <PhotoAvatar
                  name={player.name}
                  photoUrl={player.photoUrl}
                  size="sm"
                />
                <span className="font-mono text-xs text-slate-400 dark:text-slate-500">
                  #{player.id}
                </span>
                <span className="text-sm font-semibold text-slate-900 dark:text-white">
                  {player.name}
                </span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                  {player.summary.length} 项参赛
                </span>
                <div className="ml-auto flex flex-none items-center gap-1.5">
                  <button
                    onClick={() => setArchiveModal({ mode: "edit", player })}
                    aria-label={`编辑球员 ${player.name}`}
                    className={smallBtn}
                  >
                    编辑
                  </button>
                  <button
                    onClick={() => setLinksPlayerId(player.id)}
                    aria-label={`参赛关联 ${player.name}`}
                    className={smallBtn}
                  >
                    参赛关联
                  </button>
                  <button
                    onClick={() => openConfirm(player)}
                    aria-label={`删除球员 ${player.name}`}
                    className={dangerBtn}
                  >
                    删除
                  </button>
                </div>
              </div>
            </div>
          ))}

          {totalPages > 1 && (
            <nav
              aria-label="分页"
              className="flex items-center justify-center gap-2 pt-2"
            >
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                aria-label="上一页"
                className={`${smallBtn} disabled:opacity-40`}
              >
                上一页
              </button>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
                <button
                  key={n}
                  onClick={() => setPage(n)}
                  aria-label={`第 ${n} 页`}
                  aria-current={n === page ? "page" : undefined}
                  className={`rounded-full px-3 py-1 text-sm ${
                    n === page
                      ? "bg-emerald-600 text-white"
                      : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  } ${focusRing}`}
                >
                  {n}
                </button>
              ))}
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
                aria-label="下一页"
                className={`${smallBtn} disabled:opacity-40`}
              >
                下一页
              </button>
            </nav>
          )}
        </div>
      )}

      {archiveModal && (
        <PlayerArchiveModal
          initial={archiveModal.mode === "edit" ? archiveModal.player : null}
          onClose={() => setArchiveModal(null)}
          onSaved={() => {
            const isEdit = archiveModal.mode === "edit";
            setArchiveModal(null);
            showToast(isEdit ? "已保存档案" : "已创建档案", "success");
            void fetchArchives();
          }}
        />
      )}

      {linksPlayer && (
        <PlayerLinksModal
          player={linksPlayer}
          onClose={() => setLinksPlayerId(null)}
          onChanged={(verb) => {
            showToast(
              verb === "added" ? "已添加关联" : "已移除关联",
              "success",
            );
            void fetchArchives();
          }}
        />
      )}

      {confirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4 transition-opacity"
          onClick={closeConfirm}
        >
          <div
            className="w-full max-w-sm overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                删除球员档案
              </h2>
            </div>

            <div className="space-y-4 px-5 py-4">
              {confirmError && (
                <p
                  role="alert"
                  className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[13px] font-medium text-rose-700 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-300"
                >
                  {confirmError}
                </p>
              )}
              <p className="text-sm text-slate-600 dark:text-slate-300">
                确定删除球员档案「{confirm.name}」？该操作不可恢复。
              </p>
              {!cascade && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  若该档案存在参赛关联或首发记录，删除将被拒绝，需级联清除。
                </p>
              )}
            </div>

            <div className="flex gap-2.5 border-t border-slate-200 px-5 py-4 dark:border-slate-800">
              {cascade ? (
                <>
                  <button
                    type="button"
                    onClick={closeConfirm}
                    className={`flex-1 rounded-full border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 ${focusRing}`}
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmDelete}
                    disabled={deleting}
                    className={`flex-1 rounded-full bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 ${focusRing}`}
                  >
                    {deleting ? "删除中..." : "确认级联清除后删除"}
                  </button>
                </>
              ) : confirmError ? (
                <button
                  type="button"
                  onClick={closeConfirm}
                  className={`flex-1 rounded-full border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 ${focusRing}`}
                >
                  关闭
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={closeConfirm}
                    className={`flex-1 rounded-full border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 ${focusRing}`}
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmDelete}
                    disabled={deleting}
                    className={`flex-1 rounded-full bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50 ${focusRing}`}
                  >
                    {deleting ? "删除中..." : "确认删除"}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed left-1/2 top-5 z-[200] -translate-x-1/2 animate-[slideDown_0.25s_ease]">
          <div
            className={`rounded-lg px-5 py-3 text-sm font-semibold shadow-md ${toast.type === "success" ? "bg-emerald-600 text-white" : "bg-red-600 text-white"}`}
          >
            {toast.msg}
          </div>
        </div>
      )}
    </div>
  );
}
