"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useUser } from "@/lib/auth-context";
import { apiDelete } from "@/lib/api.client";
import { ApiError } from "@/lib/api-error";
import type { PlayerLinkRow, Team } from "@/lib/types";
import { ErrorState } from "@/components/ErrorState";
import { Pagination } from "@/components/Pagination";
import { TeamFormModal } from "@/components/TeamFormModal";
import { PlayerFormModal } from "@/components/PlayerFormModal";
import { focusRing } from "@/lib/focus-ring";

type TeamModalState = { mode: "create" } | { mode: "edit"; team: Team } | null;
type PlayerModalState =
  | { mode: "create"; teamId: number; teamName: string }
  | { mode: "edit"; player: PlayerLinkRow }
  | null;
type ConfirmState =
  | { kind: "team"; team: Team }
  | { kind: "player"; player: PlayerLinkRow; teamId: number }
  | null;

const smallBtn = `rounded-full border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 ${focusRing}`;
const dangerBtn = `rounded-full border border-rose-200 px-3 py-1 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-50 dark:border-rose-800 dark:text-rose-400 dark:hover:bg-rose-950/30 ${focusRing}`;

export default function AdminTeamsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, loading: userLoading } = useUser();
  const q = searchParams.get("q") ?? "";

  const [searchInput, setSearchInput] = useState(q);
  const [searchTimer, setSearchTimer] = useState<ReturnType<
    typeof setTimeout
  > | null>(null);

  const [teams, setTeams] = useState<Team[]>([]);
  const [pagination, setPagination] = useState<{
    page: number;
    pageSize: number;
    total: number;
  }>({ page: 1, pageSize: 20, total: 0 });
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState("");

  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [playersMap, setPlayersMap] = useState<Record<number, PlayerLinkRow[]>>(
    {},
  );
  const [playersError, setPlayersError] = useState<Record<number, string>>({});
  const [loadingPlayerId, setLoadingPlayerId] = useState<number | null>(null);

  const [teamModal, setTeamModal] = useState<TeamModalState>(null);
  const [playerModal, setPlayerModal] = useState<PlayerModalState>(null);
  const [confirm, setConfirm] = useState<ConfirmState>(null);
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

  // 竞态防护：递增序号标记最新请求，过期响应直接丢弃（latest-wins），
  // 避免快速切换筛选/翻页时旧响应晚到覆盖新数据
  const reqSeqRef = useRef(0);

  const fetchTeams = useCallback(
    async (page: number) => {
      const seq = ++reqSeqRef.current;
      setListLoading(true);
      setListError("");
      try {
        const qs = new URLSearchParams({ page: String(page), pageSize: "20" });
        if (q) qs.set("q", q);
        const res = await fetch(`/api/teams?${qs.toString()}`);
        if (!res.ok) throw new Error();
        const body = (await res.json()) as {
          data: Team[];
          pagination: { page: number; pageSize: number; total: number };
        };
        if (seq !== reqSeqRef.current) return;
        setTeams(body.data);
        setPagination(body.pagination);
      } catch {
        if (seq !== reqSeqRef.current) return;
        setListError("加载球队列表失败");
      } finally {
        if (seq === reqSeqRef.current) setListLoading(false);
      }
    },
    [q],
  );

  const fetchPlayers = useCallback(async (teamId: number) => {
    setLoadingPlayerId(teamId);
    try {
      const res = await fetch(`/api/players?teamId=${teamId}`);
      if (!res.ok) throw new Error();
      const body = (await res.json()) as { data: PlayerLinkRow[] };
      setPlayersMap((prev) => ({ ...prev, [teamId]: body.data }));
      setPlayersError((prev) => {
        const next = { ...prev };
        delete next[teamId];
        return next;
      });
    } catch {
      setPlayersError((prev) => ({ ...prev, [teamId]: "加载球员列表失败" }));
    } finally {
      setLoadingPlayerId(null);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchTeams(pagination.page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchTeams, pagination.page]);

  useEffect(() => {
    return () => {
      if (searchTimer) clearTimeout(searchTimer);
    };
  }, [searchTimer]);

  function onSearchChange(value: string) {
    setSearchInput(value);
    if (searchTimer) clearTimeout(searchTimer);
    setSearchTimer(
      setTimeout(() => {
        const params = new URLSearchParams(searchParams.toString());
        if (value) params.set("q", value);
        else params.delete("q");
        params.delete("page");
        router.push(`?${params.toString()}`);
      }, 300),
    );
  }

  const showToast = (msg: string, type: "success" | "error") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 2600);
  };

  const toggleExpand = (team: Team) => {
    if (expandedId === team.id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(team.id);
    if (!playersMap[team.id] && !playersError[team.id]) {
      void fetchPlayers(team.id);
    }
  };

  const openConfirm = (state: ConfirmState) => {
    setCascade(false);
    setConfirmError("");
    setConfirm(state);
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
      if (confirm.kind === "team") {
        await apiDelete(`/api/admin/teams/${confirm.team.id}`);
        setConfirm(null);
        showToast("已删除球队", "success");
        void fetchTeams(pagination.page);
      } else {
        const path = cascade
          ? `/api/admin/players/${confirm.player.playerId}?cascade=1`
          : `/api/admin/players/${confirm.player.playerId}`;
        const { player, teamId } = confirm;
        await apiDelete(path);
        setConfirm(null);
        setCascade(false);
        setPlayersMap((prev) => ({
          ...prev,
          [teamId]: (prev[teamId] ?? []).filter(
            (p) => p.playerId !== player.playerId,
          ),
        }));
        showToast("已删除球员", "success");
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === "TEAM_IN_USE") {
        setConfirmError("该球队被比赛或赛事引用，无法删除");
      } else if (err instanceof ApiError && err.code === "PLAYER_IN_USE") {
        setCascade(true);
        setConfirmError(err.message || "该球员存在于首发名单，确认后级联清除");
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

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:py-14">
      <header className="mb-6 flex items-center gap-3">
        <div className="h-2 w-2 rounded-full bg-emerald-600" />
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          球队管理
        </h1>
        <button
          onClick={() => setTeamModal({ mode: "create" })}
          className={`ml-auto rounded-full bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 ${focusRing}`}
        >
          新建球队
        </button>
      </header>

      <div className="relative mb-6">
        <input
          type="search"
          value={searchInput}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="搜索球队名称，如 红狼"
          aria-label="搜索球队"
          className={`w-full rounded-full border border-slate-200 bg-white py-2.5 pl-11 pr-4 text-sm text-slate-900 placeholder-slate-400 transition-colors focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:placeholder-slate-500 ${focusRing}`}
        />
        <svg
          className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-slate-400"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="M21 21l-4.3-4.3" />
        </svg>
      </div>

      {listLoading && (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800"
            />
          ))}
        </div>
      )}
      {listError && (
        <ErrorState
          message={listError}
          onRetry={() => void fetchTeams(pagination.page)}
        />
      )}
      {!listLoading &&
        !listError &&
        teams.length === 0 &&
        (q ? (
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center dark:border-slate-800 dark:bg-slate-800">
            <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
              没有匹配的球队
            </p>
            <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
              换个关键词试试，或清空搜索查看全部球队
            </p>
          </div>
        ) : (
          <p className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            暂无球队，点击「新建球队」创建
          </p>
        ))}

      {!listLoading && !listError && teams.length > 0 && (
        <div className="space-y-3">
          {teams.map((team) => (
            <div
              key={team.id}
              className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="h-1 bg-emerald-600" />
              <div className="px-5 py-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-slate-400 dark:text-slate-500">
                    #{team.id}
                  </span>
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">
                    {team.name}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                    {team.shortName || "—"}
                  </span>
                  <div className="ml-auto flex flex-none items-center gap-1.5">
                    <button
                      onClick={() => setTeamModal({ mode: "edit", team })}
                      aria-label={`编辑球队 ${team.name}`}
                      className={smallBtn}
                    >
                      编辑
                    </button>
                    <button
                      onClick={() => toggleExpand(team)}
                      aria-label={`${expandedId === team.id ? "收起" : "查看"} ${team.name} 球员`}
                      className={smallBtn}
                    >
                      {expandedId === team.id ? "收起" : "球员"}
                    </button>
                    <button
                      onClick={() => openConfirm({ kind: "team", team })}
                      aria-label={`删除球队 ${team.name}`}
                      className={dangerBtn}
                    >
                      删除
                    </button>
                  </div>
                </div>

                {expandedId === team.id && (
                  <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900/60">
                    <div className="mb-3 flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        球员列表
                      </span>
                      <button
                        onClick={() =>
                          setPlayerModal({
                            mode: "create",
                            teamId: team.id,
                            teamName: team.name,
                          })
                        }
                        className={`rounded-full bg-emerald-600 px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 ${focusRing}`}
                      >
                        添加球员
                      </button>
                    </div>

                    {loadingPlayerId === team.id && (
                      <div className="space-y-1.5">
                        {Array.from({ length: 2 }).map((_, i) => (
                          <div
                            key={i}
                            className="h-10 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800"
                          />
                        ))}
                      </div>
                    )}
                    {playersError[team.id] && (
                      <ErrorState
                        message={playersError[team.id]}
                        onRetry={() => void fetchPlayers(team.id)}
                      />
                    )}
                    {loadingPlayerId !== team.id &&
                      !playersError[team.id] &&
                      (playersMap[team.id]?.length ?? 0) === 0 && (
                        <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                          暂无球员，点击「添加球员」创建
                        </p>
                      )}
                    {(playersMap[team.id]?.length ?? 0) > 0 && (
                      <div className="space-y-1.5">
                        {playersMap[team.id].map((p) => (
                          <div
                            key={p.playerId}
                            className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900"
                          >
                            <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500">
                              #{p.playerId}
                            </span>
                            <span className="flex h-7 w-7 flex-none items-center justify-center rounded-lg border border-slate-200 bg-white font-mono text-xs font-bold tabular-nums text-slate-500 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-400">
                              {p.number}
                            </span>
                            <span className="truncate text-[13px] font-medium text-slate-900 dark:text-white">
                              {p.name}
                            </span>
                            <span className="flex-none rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                              {p.position}
                            </span>
                            {p.isStarter && (
                              <span className="flex-none rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400">
                                首发
                              </span>
                            )}
                            <div className="ml-auto flex flex-none items-center gap-1.5">
                              <button
                                onClick={() =>
                                  setPlayerModal({ mode: "edit", player: p })
                                }
                                aria-label={`编辑球员 ${p.name}`}
                                className={smallBtn}
                              >
                                编辑
                              </button>
                              <button
                                onClick={() =>
                                  openConfirm({
                                    kind: "player",
                                    player: p,
                                    teamId: team.id,
                                  })
                                }
                                aria-label={`删除球员 ${p.name}`}
                                className={dangerBtn}
                              >
                                删除
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {!listLoading && !listError && pagination.total > 0 && (
        <div className="mt-6 flex justify-center">
          <Pagination
            page={pagination.page}
            pageSize={pagination.pageSize}
            total={pagination.total}
            onPageChange={(n) => setPagination((p) => ({ ...p, page: n }))}
          />
        </div>
      )}

      {teamModal && (
        <TeamFormModal
          initial={teamModal.mode === "edit" ? teamModal.team : null}
          onClose={() => setTeamModal(null)}
          onSaved={(t) => {
            const isEdit = teamModal.mode === "edit";
            setTeamModal(null);
            showToast(
              isEdit ? "已保存球队" : `已创建球队「${t.name}」`,
              "success",
            );
            void fetchTeams(pagination.page);
          }}
        />
      )}

      {playerModal && (
        <PlayerFormModal
          teamId={
            playerModal.mode === "edit"
              ? playerModal.player.teamId
              : playerModal.teamId
          }
          teamName={
            playerModal.mode === "edit"
              ? playerModal.player.teamName
              : playerModal.teamName
          }
          initial={
            playerModal.mode === "edit"
              ? {
                  id: playerModal.player.playerId,
                  teamId: playerModal.player.teamId,
                  name: playerModal.player.name,
                  position: playerModal.player.position,
                  number: playerModal.player.number,
                  isStarter: playerModal.player.isStarter,
                }
              : null
          }
          onClose={() => setPlayerModal(null)}
          onSaved={() => {
            const teamId =
              playerModal.mode === "edit"
                ? playerModal.player.teamId
                : playerModal.teamId;
            const isEdit = playerModal.mode === "edit";
            setPlayerModal(null);
            showToast(isEdit ? "已保存球员" : "已添加球员", "success");
            void fetchPlayers(teamId);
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
                {confirm.kind === "team" ? "删除球队" : "删除球员"}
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
                {confirm.kind === "team"
                  ? `确定删除球队「${confirm.team.name}」？该操作不可恢复。`
                  : `确定删除球员「${confirm.player.name}」？`}
              </p>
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
                    {deleting ? "删除中..." : "确认级联清除首发后删除"}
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
